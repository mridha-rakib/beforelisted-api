// Default administrator / default agent bootstrap: no shipped credentials,
// no credential logging, existing accounts and passwords never changed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SYSTEM_DEFAULT_ADMIN } from "../src/constants/app.constants.js";
import { env } from "../src/env.js";
import { logger } from "../src/middlewares/pino-logger.js";
import { AdminSeeder } from "../src/seeders/admin.seeder.js";
import { AgentSeeder } from "../src/seeders/agent.seeder.js";

const state = vi.hoisted(() => ({
  findOne: vi.fn(),
  created: [] as any[],
  saved: [] as any[],
  hashInputs: [] as string[],
}));

vi.mock("@/middlewares/pino-logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/utils/password.utils", () => ({
  hashPassword: vi.fn(async (password: string) => {
    state.hashInputs.push(password);
    return `bcrypt-hash-${state.hashInputs.length}`;
  }),
}));

vi.mock("@/modules/user/user.model", () => {
  class User {
    static findOne = state.findOne;
    static findById = vi.fn();
    static findByIdAndUpdate = vi.fn();
    _id = { toString: () => "665f1f77bcf86cd799439099" };
    constructor(data: Record<string, unknown>) {
      Object.assign(this, data);
      state.created.push(this);
    }

    async save() {
      state.saved.push(this);
      return this;
    }
  }
  return { User };
});

vi.mock("@/modules/user/user.repository", () => ({
  UserRepository: class {
    async generateUniqueReferralCode() {
      return "AGT-SYNTH01";
    }
  },
}));

vi.mock("@/modules/agent/agent.model", () => ({
  AgentProfile: {
    findOne: vi.fn(() => ({ exec: async () => ({ _id: { toString: () => "665f1f77bcf86cd799439097" }, isActive: true }) })),
    findByIdAndUpdate: vi.fn(() => ({ exec: async () => null })),
  },
}));

vi.mock("@/modules/renter/renter.model", () => ({
  RenterModel: { updateMany: vi.fn(() => ({ exec: async () => ({ modifiedCount: 0 }) })) },
}));

const STRONG = "synthetic-bootstrap-passphrase-0001";
const originalPassword = env.ADMIN_BOOTSTRAP_PASSWORD;

function loggedText(): string {
  return JSON.stringify([
    vi.mocked(logger.info).mock.calls,
    vi.mocked(logger.warn).mock.calls,
    vi.mocked(logger.error).mock.calls,
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.created.length = 0;
  state.saved.length = 0;
  state.hashInputs.length = 0;
});

afterEach(() => {
  env.ADMIN_BOOTSTRAP_PASSWORD = originalPassword;
});

describe("AdminSeeder", () => {
  it("never modifies an existing administrator or its password, even when a bootstrap password is configured", async () => {
    env.ADMIN_BOOTSTRAP_PASSWORD = STRONG;
    const existing = { email: SYSTEM_DEFAULT_ADMIN.email, password: "existing-hash", referralCode: "ADM-EXISTING", save: vi.fn() };
    state.findOne.mockResolvedValueOnce(existing);

    await AdminSeeder.run();

    expect(existing.save).not.toHaveBeenCalled();
    expect(existing.password).toBe("existing-hash");
    expect(state.created).toHaveLength(0);
    expect(state.hashInputs).toHaveLength(0);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("ADMIN_BOOTSTRAP_PASSWORD is set but the administrator already exists"));
    expect(loggedText()).not.toContain(STRONG);
  });

  it("only backfills a missing referral code on an existing administrator", async () => {
    const existing = { email: SYSTEM_DEFAULT_ADMIN.email, password: "existing-hash", referralCode: undefined as string | undefined, save: vi.fn() };
    state.findOne.mockResolvedValueOnce(existing);

    await AdminSeeder.run();

    expect(existing.save).toHaveBeenCalledTimes(1);
    expect(existing.referralCode).toBeTruthy();
    expect(existing.password).toBe("existing-hash");
  });

  it("creates nothing when no administrator exists and no bootstrap password is configured", async () => {
    env.ADMIN_BOOTSTRAP_PASSWORD = undefined;
    state.findOne.mockResolvedValue(null);

    await AdminSeeder.run();

    expect(state.created).toHaveLength(0);
    expect(state.hashInputs).toHaveLength(0);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("no administrator was created"));
  });

  it.each(["short-pass", "   padded-short   ", " ".repeat(40)])("fails closed on a weak bootstrap password without echoing it (%j)", async (weak) => {
    env.ADMIN_BOOTSTRAP_PASSWORD = weak;
    state.findOne.mockResolvedValue(null);

    await expect(AdminSeeder.run()).rejects.toThrow("ADMIN_BOOTSTRAP_PASSWORD must contain at least 16 non-whitespace characters");
    expect(state.created).toHaveLength(0);
    if (weak.trim())
      expect(loggedText()).not.toContain(weak.trim());
  });

  it("creates the system administrator from an explicit strong bootstrap password and logs no credential", async () => {
    env.ADMIN_BOOTSTRAP_PASSWORD = STRONG;
    state.findOne.mockResolvedValue(null);

    await AdminSeeder.run();

    expect(state.hashInputs).toEqual([STRONG]);
    expect(state.saved).toHaveLength(1);
    expect(state.saved[0]).toMatchObject({
      email: SYSTEM_DEFAULT_ADMIN.email,
      fullName: SYSTEM_DEFAULT_ADMIN.fullName,
      role: "Admin",
      password: "bcrypt-hash-1",
      emailVerified: true,
      accountStatus: "active",
    });
    expect(loggedText()).not.toContain(STRONG);
    expect(loggedText()).not.toContain("bcrypt-hash-1");
  });

  it("does not promote a non-admin account that already uses the administrator email", async () => {
    env.ADMIN_BOOTSTRAP_PASSWORD = STRONG;
    state.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ role: "Agent" });

    await AdminSeeder.run();

    expect(state.created).toHaveLength(0);
    expect(logger.warn).toHaveBeenCalledWith({ role: "Agent" }, expect.stringContaining("non-admin account"));
  });
});

describe("AgentSeeder", () => {
  it("creates the default agent with an unpredictable password that is never logged", async () => {
    state.findOne.mockReturnValue({ exec: async () => null });

    await AgentSeeder.run();
    await AgentSeeder.run();

    expect(state.hashInputs).toHaveLength(2);
    for (const password of state.hashInputs)
      expect(password).toMatch(/^[\w-]{43}$/);
    expect(state.hashInputs[0]).not.toBe(state.hashInputs[1]);
    const logs = loggedText();
    for (const password of state.hashInputs)
      expect(logs).not.toContain(password);
    expect(logs).not.toMatch(/"password"/);
  });

  it("never changes the password of an existing default agent", async () => {
    const existing = {
      _id: { toString: () => "665f1f77bcf86cd799439098" },
      role: "Agent",
      fullName: "Changed Name",
      phoneNumber: "000",
      emailVerified: true,
      accountStatus: "active",
      referralCode: "AGT-EXISTING",
      password: "existing-agent-hash",
    };
    state.findOne.mockReturnValue({ exec: async () => existing });
    const { User } = await import("../src/modules/user/user.model.js");
    vi.mocked(User.findByIdAndUpdate).mockReturnValue({ exec: async () => existing } as any);

    await AgentSeeder.run();

    expect(state.hashInputs).toHaveLength(0);
    const update = vi.mocked(User.findByIdAndUpdate).mock.calls[0]?.[1] as { $set: Record<string, unknown> };
    expect(update.$set).not.toHaveProperty("password");
  });
});
