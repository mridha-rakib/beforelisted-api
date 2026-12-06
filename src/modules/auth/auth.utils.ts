import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { v4 as uuidv4 } from "uuid";

// file: src/modules/auth/auth.utils.ts
import { JWT, OTP, REFERRAL_CODE } from "@/constants/app.constants";
import { ErrorCodeEnum } from "@/enums/error-code.enum";
import { env } from "@/env";
import { UnauthorizedException } from "@/utils/app-error.utils";

import type { JWTPayload } from "../user/user.type.js";

export class AuthUtil {
  static generateAccessToken(payload: JWTPayload): string {
    return jwt.sign(payload, env.JWT_SECRET, {
      expiresIn: JWT.ACCESS_EXPIRY as any,
    });
  }

  /**

Generate Refresh Token
   */
  static generateRefreshToken(userId: string): string {
    return jwt.sign({ userId }, env.JWT_REFRESH_SECRET, {
      expiresIn: JWT.REFRESH_EXPIRY as any,
    });
  }

  /**

Verify Access Token
   */
  static verifyAccessToken(token: string): JWTPayload {
    try {
      const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
      return decoded as JWTPayload;
    }
    catch {
      // A malformed, tampered or expired token is an authentication failure
      // (401), never a server error, so clients can refresh or sign in again.
      throw new UnauthorizedException(
        "Invalid or expired access token",
        ErrorCodeEnum.AUTH_TOKEN_INVALID,
      );
    }
  }

  /**

Verify Refresh Token
   */
  static verifyRefreshToken(token: string): JWTPayload {
    try {
      const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] });
      return decoded as JWTPayload;
    }
    catch {
      throw new UnauthorizedException(
        "Invalid or expired refresh token",
        ErrorCodeEnum.AUTH_TOKEN_INVALID,
      );
    }
  }

  /**

Decode token without verification (for debugging)
   */
  static decodeToken(token: string): any {
    return jwt.decode(token);
  }

  /**

Generate Email Verification Token
   */
  static generateEmailVerificationToken(): string {
    return crypto.randomBytes(32).toString("hex");
  }

  /**

Generate OTP (4 digits)
   */
  static generateOTP(): string {
    const min = 10 ** (OTP.LENGTH - 1);
    const max = 10 ** OTP.LENGTH - 1;
    return Math.floor(Math.random() * (max - min + 1) + min).toString();
  }

  static generateReferralCode(prefix: string): string {
    const randomPart = uuidv4()
      .replace(/-/g, "")
      .substring(0, REFERRAL_CODE.LENGTH);
    return `${prefix}-${randomPart.toUpperCase()}`;
  }

  /**

Generate Referral URL Slug
   */
  static generateReferralSlug(fullName: string): string {
    const slug = fullName
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");
    return `${slug}-${uuidv4().substring(0, 8)}`;
  }

  static getTokenExpirationTime(expiryString: string): Date {
    const expiryDate = new Date();
    const match = expiryString.match(/(\d+)([dhms])/);
    if (!match)
      return expiryDate;

    const value = Number.parseInt(match[1]);

    const unit = match[2];

    switch (unit) {
      case "d":
        expiryDate.setDate(expiryDate.getDate() + value);
        break;
      case "h":
        expiryDate.setHours(expiryDate.getHours() + value);
        break;
      case "m":
        expiryDate.setMinutes(expiryDate.getMinutes() + value);
        break;
      case "s":
        expiryDate.setSeconds(expiryDate.getSeconds() + value);
        break;
    }

    return expiryDate;
  }

  static getOTPExpirationTime(): Date {
    const expiryDate = new Date();
    expiryDate.setMinutes(expiryDate.getMinutes() + OTP.EXPIRY_MINUTES);
    return expiryDate;
  }

  static getReferralCodeExpirationTime(): Date {
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + REFERRAL_CODE.EXPIRY_DAYS!);
    return expiryDate;
  }

  static isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@](?:[^\s@]|[^\s@]*[\t\v\f @\xA0\u1680\u2000-\u200A\u202F\u205F\u3000\uFEFF])[^\s@]+$/;
    return emailRegex.test(email);
  }

  static generateVerificationLink(baseURL: string, token: string): string {
    return `${baseURL}/api/v1/auth/verify-email?token=${token}`;
  }

  static generatePasswordResetLink(baseURL: string, token: string): string {
    return `${baseURL}/api/v1/auth/reset-password?token=${token}`;
  }

  static generateAdminReferralLink(
    baseURL: string,
    referralSlug: string,
  ): string {
    return `${baseURL}/auth/register?ref=${referralSlug}`;
  }

  static generateAgentReferralLink(
    baseURL: string,
    referralCode: string,
  ): string {
    return `${baseURL}/auth/register?ref=${referralCode}`;
  }
}
