// Regression coverage for the confirmed November 30 browser-QA defects:
// D-07 admin sign-in gateway, the invalid/expired token 500, D-01 referral
// message and D-05 referral-link routing. Synthetic data only.
import { hash } from "bcryptjs";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { productionConfigurationErrors } from "../src/config/production-safeguards.js";
import { MESSAGES } from "../src/constants/app.constants.js";
import { env } from "../src/env.js";
import { AuthMiddleware } from "../src/middlewares/auth.middleware.js";
import { errorHandler } from "../src/middlewares/error-handler.middleware.js";
import { AuthController } from "../src/modules/auth/auth.controller.js";
import authRouter from "../src/modules/auth/auth.route.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { AuthUtil } from "../src/modules/auth/auth.utils.js";
import { RENTER_REFERRAL_REQUIRED_MESSAGE, renterRegisterSchema } from "../src/modules/renter/renter.schema.js";
import { User } from "../src/modules/user/user.model.js";
import { emailSiteUrl, siteOrigin } from "../src/services/email-branding.js";

const PASSWORD = "synthetic-password";

async function syntheticUser(role: "Admin" | "Agent" | "Renter") {
  return {
    _id: "507f1f77bcf86cd799439011",
    email: `${role.toLowerCase()}@example.invalid`,
    fullName: `Synthetic ${role}`,
    role,
    emailVerified: true,
    accountStatus: "active",
    password: await hash(PASSWORD, 4),
  };
}

function serviceFor(user: Awaited<ReturnType<typeof syntheticUser>> | null) {
  const service = Object.create(AuthService.prototype) as any;
  service.blockedEmailService = { assertEmailNotBlocked: vi.fn().mockResolvedValue(undefined) };
  service.userService = {
    getUserByEmailWithPassword: vi.fn().mockResolvedValue(user),
    getById: vi.fn().mockResolvedValue(user),
    updateLastLogin: vi.fn().mockResolvedValue(undefined),
    toUserResponse: vi.fn().mockReturnValue({ email: user?.email, role: user?.role }),
  };
  service.renterRepository = { findRenterWithReferrer: vi.fn().mockResolvedValue({ registrationType: "normal", referredByAgentId: "synthetic" }) };
  service.generateTokens = vi.fn().mockReturnValue({ accessToken: "synthetic-access", refreshToken: "synthetic-refresh", expiresIn: "7d" });
  return service;
}

function appWithController(service: unknown) {
  const controller = new AuthController() as any;
  controller.authService = service;
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.post("/auth/login", controller.login);
  app.post("/auth/admin/login", controller.adminLogin);
  app.post("/auth/refresh-token", controller.refreshToken);
  app.post("/auth/admin/refresh-token", controller.adminRefreshToken);
  app.use(errorHandler);
  return app;
}

describe("D-07 admin sign-in gateway", () => {
  it("routes /auth/admin/login and /auth/admin/refresh-token to the admin-only handlers", () => {
    const handlerFor = (path: string) => authRouter.stack.find(layer => layer.route?.path === path)?.route?.stack.at(-1)?.handle;
    expect(handlerFor("/admin/login")).toBeTypeOf("function");
    expect(handlerFor("/admin/login")).not.toBe(handlerFor("/login"));
    expect(authRouter.stack.some(layer => layer.route?.path === "/admin/refresh-token")).toBe(true);
  });

  it("lets an administrator sign in to the Admin portal", async () => {
    const service = serviceFor(await syntheticUser("Admin"));
    const response = await request(appWithController(service))
      .post("/auth/admin/login")
      .send({ email: "admin@example.invalid", password: PASSWORD })
      .expect(200);
    expect(response.body.data.accessToken).toBe("synthetic-access");
    expect(response.headers["set-cookie"]?.[0]).toMatch(/^refreshToken=/);
  });

  it.each(["Renter", "Agent"] as const)("refuses valid %s credentials with 403 before issuing tokens or cookies", async (role) => {
    const service = serviceFor(await syntheticUser(role));
    const response = await request(appWithController(service))
      .post("/auth/admin/login")
      .send({ email: `${role.toLowerCase()}@example.invalid`, password: PASSWORD })
      .expect(403);
    expect(response.body.message).toBe(MESSAGES.AUTH.ADMIN_ACCESS_REQUIRED);
    expect(response.body.data).toBeUndefined();
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(service.generateTokens).not.toHaveBeenCalled();
    expect(service.userService.updateLastLogin).not.toHaveBeenCalled();
  });

  it("keeps invalid credentials a 401 that does not reveal the account role", async () => {
    for (const user of [await syntheticUser("Renter"), await syntheticUser("Admin"), null]) {
      const service = serviceFor(user);
      const response = await request(appWithController(service))
        .post("/auth/admin/login")
        .send({ email: "someone@example.invalid", password: "wrong-password" })
        .expect(401);
      expect(response.body.message).toBe(MESSAGES.AUTH.INVALID_CREDENTIALS);
      expect(response.headers["set-cookie"]).toBeUndefined();
    }
  });

  it("preserves normal renter and agent sign-in on /auth/login", async () => {
    for (const role of ["Renter", "Agent"] as const) {
      const service = serviceFor(await syntheticUser(role));
      if (role === "Agent")
        vi.spyOn(await import("../src/modules/agent/agent.repository.js").then(m => m.AgentProfileRepository.prototype), "findByUserId").mockResolvedValue({ isActive: true } as never);
      service.toAgentProfileResponse = vi.fn().mockReturnValue({});
      const response = await request(appWithController(service))
        .post("/auth/login")
        .send({ email: `${role.toLowerCase()}@example.invalid`, password: PASSWORD })
        .expect(200);
      expect(response.headers["set-cookie"]?.[0]).toMatch(/^refreshToken=/);
    }
  });

  it("does not upgrade a renter or agent refresh session into an Admin session", async () => {
    for (const role of ["Renter", "Agent", "Admin"] as const) {
      const user = await syntheticUser(role);
      const service = serviceFor(user);
      if (role === "Agent")
        vi.spyOn(await import("../src/modules/agent/agent.repository.js").then(m => m.AgentProfileRepository.prototype), "findByUserId").mockResolvedValue({ isActive: true } as never);
      const cookie = `refreshToken=${AuthUtil.generateRefreshToken(user._id)}`;
      const app = appWithController(service);

      const admin = await request(app).post("/auth/admin/refresh-token").set("Cookie", cookie);
      expect(admin.status, role).toBe(role === "Admin" ? 200 : 403);
      if (role !== "Admin") {
        expect(admin.body.data).toBeUndefined();
        // The user's own portal session cookie is left in place.
        expect(admin.headers["set-cookie"]).toBeUndefined();
      }

      // The portal-neutral refresh keeps working for every role.
      await request(app).post("/auth/refresh-token").set("Cookie", cookie).expect(200);
    }
  });

  it("still requires a refresh cookie on the admin refresh endpoint", async () => {
    await request(appWithController(serviceFor(null))).post("/auth/admin/refresh-token").expect(401);
  });
});

describe("invalid, malformed and expired tokens", () => {
  function protectedApp() {
    const app = express();
    app.get("/protected", AuthMiddleware.verifyToken, (_req, res) => {
      res.sendStatus(204);
    });
    app.use(errorHandler);
    return app;
  }

  it.each([
    ["malformed", "not-a-jwt"],
    ["tampered", `${jwt.sign({ userId: "507f1f77bcf86cd799439011" }, env.JWT_SECRET)}x`],
    ["wrong secret", jwt.sign({ userId: "507f1f77bcf86cd799439011" }, "synthetic-other-signing-secret")],
    ["expired", jwt.sign({ userId: "507f1f77bcf86cd799439011", exp: Math.floor(Date.now() / 1000) - 60 }, env.JWT_SECRET)],
  ])("returns 401 (not 500) for a %s access token", async (_label, token) => {
    const response = await request(protectedApp()).get("/protected").set("Authorization", `Bearer ${token}`).expect(401);
    expect(response.body.errorCode).toBe("AUTH_TOKEN_INVALID");
  });

  it("keeps a missing token a 401 with AUTH_TOKEN_NOT_FOUND", async () => {
    const response = await request(protectedApp()).get("/protected").expect(401);
    expect(response.body.errorCode).toBe("AUTH_TOKEN_NOT_FOUND");
  });

  it("still verifies HS256 signatures and rejects alg=none", () => {
    const unsigned = jwt.sign({ userId: "507f1f77bcf86cd799439011" }, "", { algorithm: "none" });
    expect(() => AuthUtil.verifyAccessToken(unsigned)).toThrow(expect.objectContaining({ statusCode: 401 }));
    expect(() => AuthUtil.verifyRefreshToken("not-a-jwt")).toThrow(expect.objectContaining({ statusCode: 401 }));
  });
});

describe("category icon upload limits", () => {
  it("rejects an icon over 1 MB with 400, not 500", async () => {
    const multer = (await import("multer")).default;
    const { CATEGORY_ICON_MAX_BYTES } = await import("../src/modules/moving-discounts/category-icon.js");
    const app = express();
    app.post("/icon", multer({ storage: multer.memoryStorage(), limits: { fileSize: CATEGORY_ICON_MAX_BYTES, files: 1 } }).single("icon"), (_req, res) => {
      res.sendStatus(204);
    });
    app.use(errorHandler);
    const response = await request(app).post("/icon").attach("icon", Buffer.alloc(CATEGORY_ICON_MAX_BYTES + 1), { filename: "big.png", contentType: "image/png" }).expect(400);
    expect(response.body.errorCode).toBe("REQUEST_TOO_LARGE");
    await request(app).post("/icon").attach("icon", Buffer.alloc(16), { filename: "ok.png", contentType: "image/png" }).expect(204);
  });
});

describe("D-01 renter registration without a referral code", () => {
  const body = { email: "renter@example.invalid", password: "password123", fullName: "Riley Example", phoneNumber: "(555) 123-4567" };

  it.each([undefined, "", "   "])("explains that a referral link is required (%j)", async (referralCode) => {
    const result = await renterRegisterSchema.safeParseAsync({ body: { ...body, referralCode } });
    expect(result.success).toBe(false);
    const issue = result.error?.issues.find(i => i.path.join(".") === "body.referralCode");
    expect(issue?.message).toBe(RENTER_REFERRAL_REQUIRED_MESSAGE);
    expect(issue?.message).not.toMatch(/expected string/i);
  });

  it("keeps referral registration and invalid-code rejection unchanged", async () => {
    expect((await renterRegisterSchema.safeParseAsync({ body: { ...body, referralCode: "AGT-ABCDEFGH" } })).success).toBe(true);
    const invalid = await renterRegisterSchema.safeParseAsync({ body: { ...body, referralCode: "XYZ-123" } });
    expect(invalid.success).toBe(false);
    expect(invalid.error?.issues[0]?.message).not.toBe(RENTER_REFERRAL_REQUIRED_MESSAGE);
  });
});

describe("D-05 site links follow the configured frontend origin", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the production site by default, without duplicated separators", () => {
    vi.stubEnv("PUBLIC_SITE_URL", "");
    expect(siteOrigin()).toBe("https://beforelisted.com");
    expect(emailSiteUrl("/signup/renter?ref=AGT-ABCDEFGH")).toBe("https://beforelisted.com/signup/renter?ref=AGT-ABCDEFGH");
    const agent = new User({ email: "agent@example.invalid", fullName: "Avery Agent", role: "Agent", referralCode: "AGT-ABCDEFGH" });
    expect(agent.get("referralLink")).toBe("https://beforelisted.com/signup/renter?ref=AGT-ABCDEFGH");
    expect(agent.get("loginLink")).toBe("https://beforelisted.com/signin?ref=AGT-ABCDEFGH");
    const admin = new User({ email: "admin@example.invalid", fullName: "Admin", role: "Admin", referralCode: "ADM-ABCDEFGH" });
    expect(admin.get("referralLink")).toBe("https://beforelisted.com/mor-team-form?ref=ADM-ABCDEFGH");
  });

  it("uses the configured acceptance/staging origin and preserves the referral code", () => {
    vi.stubEnv("PUBLIC_SITE_URL", "https://client.example.invalid/");
    const agent = new User({ email: "agent@example.invalid", fullName: "Avery Agent", role: "Agent", referralCode: "AGT-ABCDEFGH" });
    expect(agent.get("referralLink")).toBe("https://client.example.invalid/signup/renter?ref=AGT-ABCDEFGH");
    expect(agent.get("referralLink")).not.toMatch(/[^:]\/\//);
    expect(emailSiteUrl()).toBe("https://client.example.invalid/");
  });

  it.each(["http://client.example.invalid", "https://client.example.invalid/path", "https://user:pw@client.example.invalid", "javascript:alert(1)", "not a url"])(
    "ignores an unsafe PUBLIC_SITE_URL (%s) and falls back to production",
    (value) => {
      vi.stubEnv("PUBLIC_SITE_URL", value);
      expect(siteOrigin()).toBe("https://beforelisted.com");
    },
  );

  it("returns agent referral links from configuration, not request headers", async () => {
    vi.stubEnv("PUBLIC_SITE_URL", "https://client.example.invalid");
    const { AgentController } = await import("../src/modules/agent/agent.controller.js");
    const controller = new AgentController() as any;
    controller.service = { getReferralStats: vi.fn().mockResolvedValue({ referralCode: "AGT-ABCDEFGH", totalReferrals: 0, referredUsers: [] }) };
    const app = express();
    app.get("/agent/referral-link", (req, _res, next) => {
      req.user = { userId: "507f1f77bcf86cd799439011", email: "agent@example.invalid", role: "Agent", accountStatus: "active" };
      next();
    }, controller.getReferralLink);
    const response = await request(app).get("/agent/referral-link").set("Host", "attacker.example").set("X-Forwarded-Host", "attacker.example").expect(200);
    expect(response.body.data.referralLink).toBe("https://client.example.invalid/signup/renter?ref=AGT-ABCDEFGH");
    expect(response.body.data.loginLink).toBe("https://client.example.invalid/signin?ref=AGT-ABCDEFGH");
  });

  it("refuses a non-production PUBLIC_SITE_URL on the production site and malformed values", () => {
    const base = { JWT_SECRET: "a-synthetic", JWT_REFRESH_SECRET: "b-synthetic", POSTMARK_MESSAGE_STREAM: "outbound", ENABLE_SCHEDULED_JOBS: "false", ENABLE_OUTBOX_WORKERS: "true" };
    expect(productionConfigurationErrors({ ...base, CLIENT_URL: "https://beforelisted.com", PUBLIC_SITE_URL: "https://client.example.invalid" }))
      .toEqual(["PUBLIC_SITE_URL must be the production site when CLIENT_URL is the production site"]);
    expect(productionConfigurationErrors({ ...base, CLIENT_URL: "https://beforelisted.com", PUBLIC_SITE_URL: "https://beforelisted.com" })).toEqual([]);
    expect(productionConfigurationErrors({ ...base, CLIENT_URL: "https://client.example.invalid", PUBLIC_API_BASE_URL: "https://api.example.invalid/api/v1", PUBLIC_SITE_URL: "https://client.example.invalid" })).toEqual([]);
    expect(productionConfigurationErrors({ ...base, CLIENT_URL: "https://client.example.invalid", PUBLIC_API_BASE_URL: "https://api.example.invalid/api/v1", PUBLIC_SITE_URL: "http://client.example.invalid" }))
      .toEqual(["PUBLIC_SITE_URL must be an HTTPS origin without path, query or credentials"]);
  });
});
