import jwt from "jsonwebtoken";
import { afterEach, describe, expect, it } from "vitest";

import { env } from "../src/env.js";
import { AuthUtil } from "../src/modules/auth/auth.utils.js";

const original = { access: env.JWT_SECRET, refresh: env.JWT_REFRESH_SECRET };
const payload = { userId: "synthetic-user", email: "renter@example.invalid", role: "Renter", accountStatus: "active" };
afterEach(() => {
  env.JWT_SECRET = original.access;
  env.JWT_REFRESH_SECRET = original.refresh;
});
describe("synthetic JWT rotation rehearsal", () => {
  it("accepts access and refresh tokens only with their respective secrets", () => {
    const access = AuthUtil.generateAccessToken(payload);
    const refresh = AuthUtil.generateRefreshToken(payload.userId);
    expect(AuthUtil.verifyAccessToken(access)).toMatchObject(payload);
    expect(AuthUtil.verifyRefreshToken(refresh)).toMatchObject({ userId: payload.userId });
    expect(() => AuthUtil.verifyAccessToken(refresh)).toThrow("Invalid or expired access token");
    expect(() => AuthUtil.verifyRefreshToken(access)).toThrow("Invalid or expired refresh token");
  });
  it("invalidates old access tokens when the signing secret changes", () => {
    const old = AuthUtil.generateAccessToken(payload);
    env.JWT_SECRET = "synthetic-rotated-access-signing-only";
    expect(() => AuthUtil.verifyAccessToken(old)).toThrow("Invalid or expired access token");
    expect(AuthUtil.verifyAccessToken(AuthUtil.generateAccessToken(payload))).toMatchObject(payload);
  });
  it("invalidates old refresh tokens independently", () => {
    const old = AuthUtil.generateRefreshToken(payload.userId);
    env.JWT_REFRESH_SECRET = "synthetic-rotated-refresh-signing-only";
    expect(() => AuthUtil.verifyRefreshToken(old)).toThrow("Invalid or expired refresh token");
    expect(AuthUtil.verifyRefreshToken(AuthUtil.generateRefreshToken(payload.userId))).toMatchObject({ userId: payload.userId });
  });
  it("rejects another HMAC algorithm rather than negotiating it", () => {
    expect(() => AuthUtil.verifyAccessToken(jwt.sign(payload, env.JWT_SECRET, { algorithm: "HS384" }))).toThrow("Invalid or expired access token");
  });
  it("rejects an expired token", () => {
    expect(() => AuthUtil.verifyAccessToken(jwt.sign(payload, env.JWT_SECRET, { expiresIn: -1 }))).toThrow("Invalid or expired access token");
  });
});
