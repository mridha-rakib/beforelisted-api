// file: src/modules/auth/auth.controller.ts

import type { NextFunction, Request, Response } from "express";

import { COOKIE_CONFIG } from "@/config/cookie.config";
import { MESSAGES, ROLES } from "@/constants/app.constants";
import { asyncHandler } from "@/middlewares/async-handler.middleware";
import { UnauthorizedException } from "@/utils/app-error.utils";
import { ApiResponse } from "@/utils/response.utils";
import { zParse } from "@/utils/validators.utils";

import type { AuthControllerResponse } from "./auth.type.js";

import {
  changePasswordSchema,
  loginSchema,
  resendVerificationCodeSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  verifyOTPSchema,
} from "./auth.schema.js";
import { AuthService } from "./auth.service.js";

export class AuthController {
  private authService: AuthService;

  constructor() {
    this.authService = new AuthService();
  }

  /**
   * Login endpoint
   * POST /auth/login
   */
  login = asyncHandler(
    async (req: Request, res: Response, _next: NextFunction) => {
      await this.handleLogin(req, res);
    },
  );

  /**
   * Admin portal login endpoint
   * POST /auth/admin/login
   * Valid renter/agent credentials are refused with 403 before any session
   * token or cookie is issued.
   */
  adminLogin = asyncHandler(
    async (req: Request, res: Response, _next: NextFunction) => {
      await this.handleLogin(req, res, ROLES.ADMIN);
    },
  );

  private async handleLogin(
    req: Request,
    res: Response,
    requiredRole?: string,
  ): Promise<void> {
    const validated = await zParse(loginSchema, req);
    const result = await this.authService.login(
      validated.body,
      { ipAddress: req.ip || req.socket.remoteAddress },
      requiredRole ? { requiredRole } : undefined,
    );

    res.cookie(
      COOKIE_CONFIG.REFRESH_TOKEN.name,
      result.tokens.refreshToken,
      COOKIE_CONFIG.REFRESH_TOKEN.options,
    );

    const response: AuthControllerResponse = {
      user: result.user,
      accessToken: result.tokens.accessToken,
      expiresIn: result.tokens.expiresIn,
      mustChangePassword: result.mustChangePassword,
      ...(typeof result.title !== "undefined" ? { title: result.title } : {}),
      ...(typeof result.activationLink !== "undefined"
        ? { activationLink: result.activationLink }
        : {}),
      ...(result.loginLink ? { loginLink: result.loginLink } : {}),
      ...(result.agentProfile ? { agentProfile: result.agentProfile } : {}),
      ...(result.referralInfo ? { referralInfo: result.referralInfo } : {}),
    };

    ApiResponse.success(res, response, MESSAGES.AUTH.LOGIN_SUCCESS);
  }

  /**
   * Verify email with code
   * POST /auth/verify-email
   */
  verifyEmail = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(verifyEmailSchema, req);
    const result = await this.authService.verifyEmail(validated.body);

    ApiResponse.success(res, result, MESSAGES.AUTH.EMAIL_VERIFIED_SUCCESS);
  });

  /**
   * Resend verification code
   * POST /auth/resend-verification
   */
  resendVerificationCode = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(resendVerificationCodeSchema, req);

    const result = await this.authService.resendVerificationCode({
      email: validated.body.email,
    });

    ApiResponse.success(res, result, MESSAGES.AUTH.VERIFICATION_CODE_SENT);
  });

  /**
   * Verify OTP
   * POST /auth/verify-otp
   */
  verifyOTP = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(verifyOTPSchema, req);
    const result = await this.authService.verifyOTP(
      validated.body.email,
      validated.body.otp,
    );

    ApiResponse.success(res, result);
  });

  /**
   * Reset password
   * POST /auth/reset-password
   */
  resetPassword = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(resetPasswordSchema, req);
    const result = await this.authService.resetPassword(
      validated.body.email,
      validated.body.otp,
      validated.body.newPassword,
    );

    ApiResponse.success(res, result);
  });

  /**
   * Refresh token
   * POST /auth/refresh-token
   */
  refreshToken = asyncHandler(
    async (req: Request, res: Response, _next: NextFunction) => {
      const refreshToken = req.cookies[COOKIE_CONFIG.REFRESH_TOKEN.name];
      if (!refreshToken) {
        throw new UnauthorizedException("Refresh token not found");
      }

      const result = await this.authService.refreshAccessToken(refreshToken);

      ApiResponse.success(res, result);
    },
  );

  /**
   * Admin portal session refresh
   * POST /auth/admin/refresh-token
   * Issues an access token only for an Admin refresh session (403 otherwise).
   */
  adminRefreshToken = asyncHandler(
    async (req: Request, res: Response, _next: NextFunction) => {
      const refreshToken = req.cookies[COOKIE_CONFIG.REFRESH_TOKEN.name];
      if (!refreshToken) {
        throw new UnauthorizedException("Refresh token not found");
      }

      const result = await this.authService.refreshAccessToken(refreshToken, {
        requiredRole: ROLES.ADMIN,
      });

      ApiResponse.success(res, result);
    },
  );

  // ============================================
  // LOGOUT (UPDATED - Clear Cookie)
  // ============================================

  /**
   * Logout endpoint
   * POST /auth/logout
   */

  logout = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    // const token = req.headers.authorization?.replace("Bearer ", "") || "";

    const authHeader = req.headers.authorization;

    if (!authHeader) {
      throw new UnauthorizedException("No authorization header provided");
    }

    const parts = authHeader.split(" ");

    if (parts.length !== 2 || parts[0] !== "Bearer") {
      throw new UnauthorizedException("Invalid authorization header format");
    }

    const token = parts[1];

    if (!token) {
      throw new UnauthorizedException("No token provided");
    }

    const result = await this.authService.logout(token, userId);

    res.clearCookie(COOKIE_CONFIG.REFRESH_TOKEN.name, {
      httpOnly: true,
      secure: COOKIE_CONFIG.REFRESH_TOKEN.options.secure,
      sameSite: COOKIE_CONFIG.REFRESH_TOKEN.options.sameSite,
      path: "/",
    });

    ApiResponse.success(res, result, MESSAGES.AUTH.LOGOUT_SUCCESS);
  });

  /**
   * Change password for authenticated user
   * PUT /api/v1/auth/change-password
   * ✅ Protected: All authenticated users (Agent, Renter, Admin, User)
   * ✅ Unified: Single endpoint for all user types
   * ✅ Works for all roles without role-specific logic
   */
  changePassword = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(changePasswordSchema, req);
    const userId = req.user!.userId;

    const result = await this.authService.changePassword(
      userId,
      validated.body.currentPassword,
      validated.body.newPassword,
    );

    ApiResponse.success(res, result, "Password changed successfully");
  });
}
