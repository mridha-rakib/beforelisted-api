// file: src/modules/renter/renter.controller.ts

import type { NextFunction, Request, Response } from "express";

import { COOKIE_CONFIG } from "@/config/cookie.config";
import { asyncHandler } from "@/middlewares/async-handler.middleware";
import { logger } from "@/middlewares/pino-logger";
import { BadRequestException } from "@/utils/app-error.utils";
import { buildExcelDownloadResponse } from "@/utils/excel-response.utils";
import { requiredRouteParam } from "@/utils/request-param.utils";
import { ApiResponse } from "@/utils/response.utils";
import { zParse } from "@/utils/validators.utils";

import { adminReactivateMarketing, adminUnsubscribeFromMarketing, unsubscribeFromMarketing } from "./marketing-unsubscribe.js";
import { processMarketingSubscriptionChange, validMarketingWebhookAuth } from "./marketing-webhook.js";
import {
  adminReferralRenterRegisterSchema,
  agentReferralRenterRegisterSchema,
  getRenterProfileSchema,
  renterListSchema,
  renterRegisterSchema,
  updateRenterProfileSchema,
} from "./renter.schema.js";
import { RenterService } from "./renter.service.js";

/**
 * Renter Controller
 * ✅ Handles HTTP requests for renter authentication and profile
 * ✅ Supports referral-based registration flows
 */
export class RenterController {
  private service: RenterService;

  constructor() {
    this.service = new RenterService();
  }

  unsubscribeMarketing = asyncHandler(async (req: Request, res: Response) => {
    if (typeof req.body?.token !== "string" || req.body.token.length > 4096)
      throw new BadRequestException("Invalid unsubscribe link");
    await unsubscribeFromMarketing(req.body.token);
    ApiResponse.success(res, null, "Unsubscribed from marketing emails");
  });

  marketingSubscriptionWebhook = asyncHandler(async (req: Request, res: Response) => {
    if (!validMarketingWebhookAuth(req.headers.authorization)) {
      res.sendStatus(401);
      return;
    }
    await processMarketingSubscriptionChange(req.body);
    res.sendStatus(200);
  });

  adminUnsubscribeMarketing = asyncHandler(async (req: Request, res: Response) => {
    await adminUnsubscribeFromMarketing(requiredRouteParam(req.params.renterId, "renterId"));
    ApiResponse.success(res, null, "Unsubscribed from marketing emails");
  });

  adminReactivateMarketing = asyncHandler(async (req: Request, res: Response) => {
    await adminReactivateMarketing(requiredRouteParam(req.params.renterId, "renterId"));
    ApiResponse.success(res, null, "Marketing emails activated");
  });

  // ============================================
  // REGISTRATION ENDPOINTS
  // ============================================

  getRegistrationLinkStatus = asyncHandler(
    async (req: Request, res: Response) => {
      const referralCode = String(req.query.referralCode || req.query.ref || "")
        .trim();

      if (!referralCode) {
        throw new BadRequestException("Referral code is required");
      }

      const result
        = await this.service.getRegistrationLinkStatus(referralCode);

      ApiResponse.success(res, result, "Registration link is active");
    },
  );

  /**
   * PUBLIC: Register as Renter (Referral required)
   * POST /renter/register
   * ✅ Auto-detects: Agent Referral or Admin Referral
   */
  registerRenter = asyncHandler(
    async (req: Request, res: Response, _next: NextFunction) => {
      const validated = await zParse(renterRegisterSchema, req);
      const result = await this.service.registerRenter(validated.body, {
        ipAddress: req.ip || req.socket.remoteAddress,
      });

      // Set refresh token in httpOnly cookie
      res.cookie(
        COOKIE_CONFIG.REFRESH_TOKEN.name,
        result.tokens.refreshToken,
        COOKIE_CONFIG.REFRESH_TOKEN.options,
      );

      ApiResponse.created(res, result, "Renter registered successfully");
    },
  );

  /**
   * PUBLIC: Register with Agent Referral (Explicit)
   * POST /renter/register/agent-referral
   */
  registerAgentReferralRenter = asyncHandler(
    async (req: Request, res: Response) => {
      const validated = await zParse(agentReferralRenterRegisterSchema, req);
      const result = await this.service.registerRenter(validated.body, {
        ipAddress: req.ip || req.socket.remoteAddress,
      });

      res.cookie(
        COOKIE_CONFIG.REFRESH_TOKEN.name,
        result.tokens.refreshToken,
        COOKIE_CONFIG.REFRESH_TOKEN.options,
      );

      ApiResponse.created(res, result, "Renter registered via agent referral");
    },
  );

  /**
   * PUBLIC: Register with Admin Referral (Passwordless)
   * POST /renter/register/admin-referral
   */
  registerAdminReferralRenter = asyncHandler(
    async (req: Request, res: Response) => {
      const validated = await zParse(adminReferralRenterRegisterSchema, req);
      const result = await this.service.registerRenter(validated.body, {
        ipAddress: req.ip || req.socket.remoteAddress,
      });

      res.cookie(
        COOKIE_CONFIG.REFRESH_TOKEN.name,
        result.tokens.refreshToken,
        COOKIE_CONFIG.REFRESH_TOKEN.options,
      );

      ApiResponse.created(
        res,
        {
          ...result,
          message:
            "Password has been sent to your email. Please change it on first login.",
        },
        "Renter registered via admin referral (passwordless)",
      );
    },
  );

  /**
   * AUTHENTICATED: Get renter profile
   * GET /renter/profile
   */
  getRenterProfile = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const result = await this.service.getRenterProfile(userId);

    ApiResponse.success(res, result, "Renter profile retrieved successfully");
  });

  /**
   * AUTHENTICATED: Update renter profile
   * PUT /renter/profile
   */
  updateRenterProfile = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(updateRenterProfileSchema, req);
    const userId = req.user!.userId;
    const result = await this.service.updateRenterProfile(
      userId,
      validated.body,
    );

    ApiResponse.success(res, result, "Renter profile updated successfully");
  });

  /**
   * AUTHENTICATED: Delete renter profile
   * DELETE /renter/profile
   */
  deleteRenterProfile = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const result = await this.service.deleteRenterProfile(userId);

    ApiResponse.success(res, result, "Renter profile deleted successfully");
  });

  toggleEmailSubscription = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const result = await this.service.toggleEmailSubscription(userId);

    ApiResponse.success(
      res,
      result,
      "Renter email subscription updated successfully",
    );
  });

  /**
   * ADMIN: Get renter profile by ID
   * GET /renter/admin/:userId
   */
  adminGetRenterProfile = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(getRenterProfileSchema, req);
    const result = await this.service.getRenterProfile(validated.params.userId);

    ApiResponse.success(res, result, "Renter profile retrieved successfully");
  });

  /**
   * ADMIN: Get all renters (paginated, filterable)
   * GET /admin/renters?page=1&limit=10&accountStatus=active
   * Protected: Admins only
   */
  getAllRenters = asyncHandler(async (req: Request, res: Response) => {
    const validated = await zParse(renterListSchema, req);
    const { accountStatus } = validated.query;

    const result = await this.service.getAllRenters(
      validated.query,
      accountStatus,
    );

    ApiResponse.paginated(
      res,
      result.data,
      result.pagination,
      "Renters retrieved successfully",
    );
  });

  /**
   * ADMIN: Get renter details with referral info and listings
   * GET /admin/renters/:renterId
   * Protected: Admins only
   *
   * Response includes:
   * - Basic renter info
   * - Referral information (who referred this renter)
   * - All pre-market listings (active + deactivated)
   */
  getRenterDetailsForAdmin = asyncHandler(
    async (req: Request, res: Response) => {
      const renterId = requiredRouteParam(req.params.renterId, "renterId");

      if (!renterId || renterId.length !== 24) {
        throw new BadRequestException("Invalid renter ID format");
      }

      const renter = await this.service.getRenterDetailsForAdmin(renterId);

      logger.info({ renterId }, "Admin viewed renter details");

      ApiResponse.success(res, renter, "Renter details retrieved successfully");
    },
  );

  downloadRentersConsolidatedExcel = asyncHandler(
    async (req: Request, res: Response) => {
      const metadata = await this.service.getRentersConsolidatedExcel();
      const data = buildExcelDownloadResponse({
        fileName: metadata.fileName,
        fileUrl: metadata.fileUrl,
        key: metadata.key,
        version: metadata.version,
        lastUpdated: metadata.lastUpdated,
      });

      ApiResponse.success(
        res,
        data,
        "Consolidated Renter Excel file info retrieved",
      );
    },
  );
}
