// file: src/modules/grant-access/grant-access.service.ts

import { Types } from "mongoose";

import { logger } from "@/middlewares/pino-logger";
import { emailService } from "@/services/email.service";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@/utils/app-error.utils";
import {
  BROKER_FEE_REQUIRED_MESSAGE,
  isBrokerFeeMissing,
} from "@/utils/broker-fee.utils";
import {
  hasRiskyOpportunityDetailsWording,
  OPPORTUNITY_DETAILS_RISKY_WORDING_MESSAGE,
} from "@/utils/opportunity-details.utils";

import type { IPreMarketRequest } from "../pre-market/pre-market.model.js";
import type { BrokerFee, IGrantAccessRequest } from "./grant-access.model.js";

import { AgentProfileRepository } from "../agent/agent.repository.js";
import { NotificationService } from "../notification/notification.service.js";
import { resolveRenterOpportunityEmailScope } from "../pre-market/pre-market-email-scope.utils.js";
import { PreMarketNotifier } from "../pre-market/pre-market-notifier.js";
import { PreMarketRepository } from "../pre-market/pre-market.repository.js";
import { PreMarketService } from "../pre-market/pre-market.service.js";
import { RenterRepository } from "../renter/renter.repository.js";
import { UserRepository } from "../user/user.repository.js";
import { GrantAccessRepository } from "./grant-access.repository.js";

export class GrantAccessService {
  private readonly grantAccessRepository: GrantAccessRepository;
  private readonly preMarketRepository: PreMarketRepository;
  private readonly preMarketService: PreMarketService;
  private readonly notifier: PreMarketNotifier;
  private readonly notificationService: NotificationService;
  private readonly userRepository: UserRepository;
  private readonly agentRepository: AgentProfileRepository;
  private readonly renterRepository: RenterRepository;

  constructor() {
    this.grantAccessRepository = new GrantAccessRepository();
    this.preMarketRepository = new PreMarketRepository();
    this.preMarketService = new PreMarketService();
    this.notifier = new PreMarketNotifier();
    this.notificationService = new NotificationService();
    this.userRepository = new UserRepository();
    this.agentRepository = new AgentProfileRepository();
    this.renterRepository = new RenterRepository();
  }

  async getRequestById(requestId: string): Promise<IPreMarketRequest | null> {
    return await this.preMarketRepository.getRequestById(requestId);
  }

  /**
   * Adds full renter and referrer details to a pre-market request for authorized agent views.
   * Expects a request with renterId and the viewing agent user ID.
   * Can return null renter info when the renter profile is missing or fail if referral lookups error.
   */
  public async enrichRequestWithFullRenterInfo(
    request: IPreMarketRequest,
    _agentId: string,
  ) {
    const renter = await this.renterRepository.findRenterWithReferrer(
      request.renterId.toString(),
    );

    if (!renter) {
      logger.warn(
        { renterId: request.renterId, requestId: request.requestId },
        "Renter not found for request",
      );
      return { ...request, renterInfo: null };
    }

    // Get referrer information if applicable
    let referrerInfo = null;

    if (renter.referredByAgentId) {
      const referrer = await this.userRepository.findById(
        renter.referredByAgentId.toString(),
      );
      if (referrer) {
        const referrerId = referrer._id?.toString();
        const referrerAgentProfile = referrerId
          ? await this.agentRepository.findByUserId(referrerId)
          : null;
        referrerInfo = {
          referrerId: referrer._id?.toString(),
          referrerName: referrer.fullName,
          activationLink: referrerAgentProfile?.activationLink || null,
          referrerRole: "Agent",
          referralType: "agent_referral",
        };
      }
    }
    else if (renter.referredByAdminId) {
      const referrer = await this.userRepository.findById(
        renter.referredByAdminId._id,
      );
      if (referrer) {
        referrerInfo = {
          referrerId: referrer._id?.toString(),
          referrerName: referrer.fullName,
          referrerRole: "Admin",
          referralType: "admin_referral",
        };
      }
    }

    // Build full renter info
    const renterInfo = {
      renterId: renter._id?.toString(),
      renterName: renter.fullName,
      renterEmail: renter.email,
      renterPhone: renter.phoneNumber,
      registrationType: renter.registrationType,
      referrer: referrerInfo,
    };

    // Return enriched request
    return {
      ...request,
      renterInfo,
    };
  }

  /**
   * Creates a pending grant-access request for an agent to view renter information.
   * Expects an agent user ID, active pre-market request ID, and selected representation type.
   * Can fail when the listing is missing/inactive, an access request already exists, or persistence/notification fails.
   */
  async requestAccess(
    agentId: string,
    preMarketRequestId: string,
    representationType:
      | "owner_representation"
      | "renter_representation" = "renter_representation",
    opportunityDetails?: string,
    brokerFee?: BrokerFee,
  ): Promise<IGrantAccessRequest> {
    const normalizedOpportunityDetails = opportunityDetails?.trim()
      ? opportunityDetails.trim().slice(0, 350)
      : undefined;
    if (hasRiskyOpportunityDetailsWording(normalizedOpportunityDetails)) {
      throw new BadRequestException(OPPORTUNITY_DETAILS_RISKY_WORDING_MESSAGE);
    }
    if (isBrokerFeeMissing(brokerFee)) {
      throw new BadRequestException(BROKER_FEE_REQUIRED_MESSAGE);
    }

    const listingActivationCheck
      = await this.preMarketRepository.findByIdWithActivationStatus(
        preMarketRequestId,
      );

    if (!listingActivationCheck) {
      throw new NotFoundException("Pre-market request not found");
    }

    if (listingActivationCheck.scope === "All Market" && representationType === "owner_representation") {
      throw new BadRequestException("All Market requests only allow renter representation.");
    }

    if (!listingActivationCheck.isActive) {
      throw new ForbiddenException(
        "This listing is no longer accepting requests",
      );
    }

    await this.preMarketService.ensureRegisteredAgentCanMatchRequest(
      agentId,
      listingActivationCheck,
    );

    const existing = representationType === "owner_representation"
      ? null
      : await this.grantAccessRepository.findByAgentAndRequest(
          agentId,
          preMarketRequestId,
        );

    if (existing) {
      if (existing.status === "free" || existing.status === "paid") {
        throw new ConflictException(
          "You already have access to this pre-market request",
        );
      }

      if (existing.status === "pending") {
        // Agent is sending an additional opportunity message on a pending
        // grant. Don't create a duplicate pending record — instead, append
        // the new message to history, refresh `opportunityDetails`, and
        // re-notify the admin so they see the follow-up.
        return await this.handleAdditionalOpportunityOnPendingGrant(
          existing,
          agentId,
          preMarketRequestId,
          normalizedOpportunityDetails,
          listingActivationCheck,
          brokerFee,
        );
      }

      // approved or rejected — re-applying requires admin to flip status
      throw new ConflictException(
        `You have already requested access to this property. `
        + `Current status: ${existing.status}. `
        + `Please wait for admin decision or contact support.`,
      );
    }

    // Owner-representation matches do not create a grant-access record or
    // change visibility. Their match still produces Upcoming (M). Stored on the
    // request as `ownerRepresentationMatches[]` and the registered agent (the
    // renter's referring agent) is notified by email #29. The match also does
    // NOT require admin approval — owner-rep is a heads-up, not access.
    if (representationType === "owner_representation") {
      const matchedAgent = await this.userRepository.findById(agentId);
      const matchedAgentProfile
        = await this.agentRepository.findByUserId(agentId);

      const ownerMatch = await this.preMarketRepository.addOwnerRepresentationMatch(
        preMarketRequestId,
        agentId,
        {
          fullName: matchedAgent?.fullName,
          title: matchedAgentProfile?.title,
          brokerage: matchedAgentProfile?.brokerageName,
          email: matchedAgent?.email,
          phoneNumber: matchedAgent?.phoneNumber,
        },
        normalizedOpportunityDetails,
        listingActivationCheck.scope === "All Market" ? "All Market" : "Upcoming",
        brokerFee,
      );
      if (!ownerMatch) 
        throw new ConflictException("Request changed or is no longer Upcoming; refresh before matching");

      await this.preMarketService.notifyRegisteredAgentAboutOwnerRepresentationMatch(
        agentId,
        listingActivationCheck,
        normalizedOpportunityDetails,
      ).catch((error) => {
        logger.error(
          { error, agentId, preMarketRequestId },
          "Failed to send owner representation match acknowledgment (non-blocking)",
        );
      });

      // Return a stub object that satisfies the API contract — non-admin
      // approval isn't needed for owner-representation matches.
      const stubCreatedAt = new Date();
      return {
        _id: new Types.ObjectId(),
        preMarketRequestId,
        agentId,
        status: "approved",
        representation_type: representationType,
        representationSelectedAt: stubCreatedAt,
        ...(normalizedOpportunityDetails
          ? { opportunityDetails: normalizedOpportunityDetails }
          : {}),
        ...(brokerFee ? { brokerFee } : {}),
        createdAt: stubCreatedAt,
      } as unknown as IGrantAccessRequest;
    }

    // Create grant access request
    let grantAccess: IGrantAccessRequest;
    try {
      grantAccess = await this.grantAccessRepository.create({
        preMarketRequestId,
        agentId,
        status: "pending",
        brokerFee,
        representation_type: representationType,
        representationSelectedAt: new Date(),
        scopeAtMatch:
          listingActivationCheck.scope === "All Market" ? "All Market" : "Upcoming",
        matchedRenterUpdatedAt:
          listingActivationCheck.searchActivity?.lastRenterUpdatedAt ?? new Date(),
        ...(normalizedOpportunityDetails
          ? { opportunityDetails: normalizedOpportunityDetails }
          : {}),
        createdAt: new Date(),
      });
    }
    catch (error) {
      throw error;
    }

    // Owner-representation matches are handled above (early return); here we
    // know we have an `ownerRepresentationMatch`-renter match (or other)
    // request. For renter-representation the All-Market request is flipped
    // private so other agents no longer see it; for owner-representation the
    // request stays public so other agents can still match.
    await this.preMarketRepository.setAllMarketRequestPrivateAfterMatch(
      preMarketRequestId,
    );

    logger.info({ agentId }, `Grant access requested: ${preMarketRequestId}`);

    // Seed opportunityDetailsHistory with the first message so future
    // additional-opportunity calls can append to it.
    if (normalizedOpportunityDetails) {
      await this.grantAccessRepository.updateById(grantAccess._id.toString(), {
        opportunityDetailsHistory: [
          {
            message: normalizedOpportunityDetails,
            sentAt: new Date(),
            isAdditionalOpportunity: false,
          },
        ],
      });
    }

    await this.notifyAdminOfGrantRequest(
      grantAccess,
      agentId,
      preMarketRequestId,
      listingActivationCheck,
      { isAdditionalOpportunity: false },
    );

    return grantAccess;
  }

  /**
   * Handle an additional opportunity message sent by an agent who already has
   * a `pending` grant for the same request. Appends the new message to
   * `opportunityDetailsHistory`, refreshes `opportunityDetails`, and re-fires
   * the admin notifications so they see the follow-up.
   *
   * Best-effort: notifications never throw.
   */
  private async handleAdditionalOpportunityOnPendingGrant(
    existing: IGrantAccessRequest,
    agentId: string,
    preMarketRequestId: string,
    normalizedOpportunityDetails: string | undefined,
    listingActivationCheck: IPreMarketRequest,
    brokerFee?: BrokerFee,
  ): Promise<IGrantAccessRequest> {
    const now = new Date();

    // If a new message is supplied, append to history and update top-level
    // field. If no message is supplied, leave existing data untouched.
    if (normalizedOpportunityDetails) {
      const previousHistory = Array.isArray(existing.opportunityDetailsHistory)
        ? existing.opportunityDetailsHistory
        : [];
      const updatedHistory = [
        ...previousHistory,
        {
          message: normalizedOpportunityDetails,
          sentAt: now,
          isAdditionalOpportunity: true,
        },
      ];

      const updatedGrant = await this.grantAccessRepository.updateById(
        existing._id.toString(),
        {
          brokerFee,
          opportunityDetails: normalizedOpportunityDetails,
          opportunityDetailsHistory: updatedHistory,
        },
      );

      logger.info(
        {
          agentId,
          preMarketRequestId,
          grantAccessId: existing._id.toString(),
          historyLength: updatedHistory.length,
        },
        "📝 Additional opportunity message recorded on pending grant",
      );

      const grantForNotifications = updatedGrant ?? existing;
      await this.notifyAdminOfGrantRequest(
        grantForNotifications,
        agentId,
        preMarketRequestId,
        listingActivationCheck,
        { isAdditionalOpportunity: true },
      );

      return grantForNotifications;
    }

    // A follow-up can change the fee even without a new message.
    const updatedGrant = await this.grantAccessRepository.updateById(
      existing._id.toString(),
      { brokerFee },
    );
    const grantForNotifications = updatedGrant ?? Object.assign(existing, { brokerFee });
    await this.notifyAdminOfGrantRequest(
      grantForNotifications,
      agentId,
      preMarketRequestId,
      listingActivationCheck,
      { isAdditionalOpportunity: true },
    );

    return grantForNotifications;
  }

  /**
   * Fire both admin notifications for a grant request: in-app notification
   * via NotificationService, then email via PreMarketNotifier. Best-effort;
   * never throws.
   */
  private async notifyAdminOfGrantRequest(
    grantAccess: IGrantAccessRequest,
    agentId: string,
    preMarketRequestId: string,
    listingActivationCheck: IPreMarketRequest,
    options?: { isAdditionalOpportunity?: boolean },
  ): Promise<void> {
    const isAdditionalOpportunity = options?.isAdditionalOpportunity === true;

    try {
      const agent = await this.userRepository.findById(agentId);
      const agentProfile = await this.agentRepository.findByUserId(agentId);

      if (agent && agentProfile && listingActivationCheck) {
        logger.info(
          { isAdditionalOpportunity },
          "Preparing to notify admins about grant access request",
        );
        await this.notificationService.notifyAdminAboutGrantAccessRequest({
          agentId,
          agentName: agent.fullName,
          agentEmail: agent.email,
          agentCompany: agentProfile.brokerageName,
          licenseNumber: agentProfile.licenseNumber,
          preMarketRequestId,
          propertyTitle: listingActivationCheck.requestName,
          location:
            listingActivationCheck.locations
              ?.map(l => l.borough)
              .join(", ") || "Unknown Location",
          renterName: listingActivationCheck.renterId
            ? `Renter ${listingActivationCheck.renterId}`
            : undefined,
          grantAccessId: grantAccess._id.toString(),
          isAdditionalOpportunity,
        });

        logger.info(
          {
            agentId,
            preMarketRequestId,
            grantAccessId: grantAccess._id,
            isAdditionalOpportunity,
          },
          isAdditionalOpportunity
            ? "✅ Admin notification created for additional opportunity"
            : "✅ Admin notification created for grant access request",
        );
      }
    }
    catch (notificationError) {
      logger.error(
        {
          error: notificationError,
          agentId,
          preMarketRequestId,
          isAdditionalOpportunity,
        },
        "⚠️ Failed to create admin notification (non-blocking)",
      );
    }

    try {
      await this.notifier.notifyAdminOfGrantAccessRequest(grantAccess, {
        isAdditionalOpportunity,
      });
    }
    catch (emailError) {
      logger.error(
        {
          error: emailError,
          agentId,
          preMarketRequestId,
          isAdditionalOpportunity,
        },
        "⚠️ Failed to send admin email for grant access request (non-blocking)",
      );
    }
  }

  /**
   * Applies an admin decision to a grant-access request: reject or approve free.
   */
  async adminDecideAccess(
    grantAccessId: string,
    decision: {
      action: "free" | "reject";
      adminId: string;
      isFree?: boolean;
      notes?: string;
    },
  ): Promise<IGrantAccessRequest> {
    const grantAccess
      = await this.grantAccessRepository.findById(grantAccessId);

    if (!grantAccess) {
      throw new NotFoundException("Grant access request not found");
    }

    const agent = await this.userRepository.findById(
      grantAccess.agentId.toString(),
    );
    const preMarketRequest = await this.preMarketRepository.findById(
      grantAccess.preMarketRequestId.toString(),
    );

    // REJECT
    if (decision.action === "reject") {
      grantAccess.status = "rejected";
      grantAccess.adminDecision = {
        decidedBy: decision.adminId as any,
        decidedAt: new Date(),
        notes: decision.notes,
        isFree: false,
      };

      await this.grantAccessRepository.updateById(grantAccessId, grantAccess);
      await this.preMarketRepository.releaseRequestLock(
        grantAccess.preMarketRequestId.toString(),
        grantAccess.agentId.toString(),
      );
      await this.notifier.notifyAgentOfRejection(grantAccess);

      try {
        if (agent && preMarketRequest) {
          await this.notificationService.notifyAgentAboutGrantAccessRejected({
            grantAccessId,
            agentId: grantAccess.agentId,
            agentName: agent.fullName || "Agent",
            propertyTitle: preMarketRequest.requestName || "Pre-Market Request",
            location:
              preMarketRequest.locations
                ?.map(loc => loc?.borough)
                .filter(Boolean)
                .join(", ") || "Unknown Location",
            rejectionReason: decision.notes,
            rejectedBy: decision.adminId,
            notes: decision.notes,
          });

          logger.info(
            { grantAccessId, agentId: grantAccess.agentId },
            "✅ Agent notification sent for rejection",
          );
        }
      }
      catch (notificationError) {
        logger.error(
          { error: notificationError, grantAccessId },
          "⚠️ Failed to send agent rejection notification (non-blocking)",
        );
      }

      logger.info(`Grant access rejected: ${grantAccessId}`);

      return grantAccess;
    }

    if (decision.action === "free" && decision.isFree) {
      if (!preMarketRequest) {
        throw new NotFoundException("Pre-market request not found");
      }
      await this.preMarketService.ensureRegisteredAgentCanMatchRequest(
        grantAccess.agentId.toString(),
        preMarketRequest,
      );

      grantAccess.status = "free";
      grantAccess.payment = {
        amount: grantAccess.payment?.amount ?? 0,
        currency: grantAccess.payment?.currency ?? "USD",
        paymentStatus: "free",
        failureCount: grantAccess.payment?.failureCount ?? 0,
        failedAt: grantAccess.payment?.failedAt ?? [],
        succeededAt: grantAccess.payment?.succeededAt,
      };
      grantAccess.adminDecision = {
        decidedBy: decision.adminId as any,
        decidedAt: new Date(),
        isFree: true,
        notes: decision.notes,
      };

      await this.preMarketRepository.addAgentToViewedBy(
        grantAccess.preMarketRequestId.toString(),
        grantAccess.agentId.toString(),
        "normalAgents",
      );

      await this.grantAccessRepository.updateById(grantAccessId, grantAccess);
      if (grantAccess.representation_type !== "owner_representation") {
        await this.preMarketRepository.setAllMarketRequestPrivateAfterMatch(
          grantAccess.preMarketRequestId,
        );
      }
      const isRegisteredAllMarketMatch
        = preMarketRequest?.scope === "All Market"
          && grantAccess.representation_type !== "owner_representation"
          && await this.preMarketService.isRegisteredAgentForRequest(
            grantAccess.agentId.toString(),
            preMarketRequest,
          );
      // Template #6C already CCs the registered agent. Do not send a second
      // approval/match email for their own All Market renter.
      if (!isRegisteredAllMarketMatch) {
        await this.notifier.notifyAgentOfApproval(grantAccess, true);
      }
      this.notifyRenterOpportunityForFreeMatch(
        grantAccess,
        preMarketRequest,
      ).catch((error) => {
        logger.error(
          { error, grantAccessId },
          "Failed to send renter opportunity email after free approval (non-blocking)",
        );
      });

      try {
        if (agent && preMarketRequest) {
          await this.notificationService.notifyAgentAboutGrantAccessApproved({
            grantAccessId,
            agentId: grantAccess.agentId,
            agentName: agent.fullName || "Agent",
            propertyTitle: preMarketRequest.requestName || "Pre-Market Request",
            location:
              preMarketRequest.locations
                ?.map(loc => loc?.borough)
                .filter(Boolean)
                .join(", ") || "Unknown Location",
            approvedBy: decision.adminId,
            isFree: true,
            notes: decision.notes,
          });

          logger.info(
            { grantAccessId, agentId: grantAccess.agentId },
            "✅ Agent notification sent for free approval",
          );
        }
      }
      catch (notificationError) {
        logger.error(
          { error: notificationError, grantAccessId },
          "⚠️ Failed to send agent approval notification (non-blocking)",
        );
      }

      logger.info(`Grant access approved (free): ${grantAccessId}`);

      return grantAccess;
    }

    throw new BadRequestException("Invalid decision action");
  }

  async getAdminPayments(filters?: {
    paymentStatus?: "pending" | "succeeded" | "failed";
    accessStatus?: "pending" | "free" | "rejected" | "paid";
    page?: number;
    limit?: number;
    excludeFree?: boolean;
    excludeRejected?: boolean;
    requirePayment?: boolean;
  }): Promise<{
    data: any[];
    pagination: {
      total: number;
      page: number;
      limit: number;
      pages: number;
    };
  }> {
    logger.info({ filters }, "Admin fetching all payments");

    const result = await this.grantAccessRepository.getAllWithPaymentInfo({
      ...filters,
      excludeFree: filters?.excludeFree ?? true,
      excludeRejected: filters?.excludeRejected ?? true,
      requirePayment: filters?.requirePayment ?? true,
    });

    const agentUserIds = Array.from(
      new Set(
        result.data
          .map((item: any) =>
            typeof item.agentId === "object" && item.agentId !== null
              ? item.agentId?._id?.toString?.() || item.agentId?.id?.toString?.()
              : item.agentId?.toString?.(),
          )
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const activationLinkByAgentId = new Map<string, string | null>();
    await Promise.all(
      agentUserIds.map(async (agentUserId) => {
        const agentProfile = await this.agentRepository.findByUserId(agentUserId);
        activationLinkByAgentId.set(
          agentUserId,
          agentProfile?.activationLink || null,
        );
      }),
    );

    // Enrich with additional info
    const enrichedData = result.data.map((item: any) => {
      const resolvedAgentId
        = typeof item.agentId === "object" && item.agentId !== null
          ? item.agentId?._id?.toString?.() || item.agentId?.id?.toString?.() || ""
          : item.agentId?.toString?.() || "";

      return {
        id: item._id,
        agentId: resolvedAgentId,
        agentName: item.agentId?.fullName || "Unknown",
        agentEmail: item.agentId?.email || "N/A",
        agentPhone: item.agentId?.phoneNumber || "N/A",
        activationLink: resolvedAgentId
          ? (activationLinkByAgentId.get(resolvedAgentId) ?? null)
          : null,
        preMarketRequestId:
          item.preMarketRequestId?.id || item.preMarketRequestId,
        listingRequestId: item.preMarketRequestId?.requestId || "N/A",
        status: item.status, // pending, free, rejected, paid
        paymentStatus: item.payment?.paymentStatus || "N/A", // pending, succeeded, failed
        amount: item.payment?.amount || 0,
        currency: item.payment?.currency || "USD",
        isFree: item.adminDecision?.isFree || false,
        failureCount: item.payment?.failureCount || 0,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        decisionNotes: item.adminDecision?.notes || null,
        decisionDate: item.adminDecision?.decidedAt || null,
      };
    });

    logger.info(
      { count: enrichedData.length, total: result.pagination.total },
      "Admin payments retrieved",
    );

    return {
      data: enrichedData,
      pagination: result.pagination,
    };
  }

  /**
   * Get payment statistics (Admin only)
   */
  async getAdminPaymentStats(): Promise<any> {
    logger.info("Admin fetching payment statistics");

    const stats = await this.grantAccessRepository.getPaymentStats();

    logger.info(stats, "Payment statistics retrieved");

    return {
      overview: {
        totalRequests: stats.totalRequests,
        totalPaid: stats.totalPaid,
        totalPending: stats.totalPending,
        totalFailed: stats.totalFailed,
      },
      revenue: {
        totalRevenue: stats.totalRevenue,
        averagePayment: Math.round(stats.averagePayment * 100) / 100,
      },
      breakdown: {
        byPaymentStatus: stats.paymentsByStatus,
        byAccessStatus: stats.paymentsByAccessStatus,
      },
    };
  }

  async deleteAdminPayment(paymentId: string, _adminId: string): Promise<any> {
    const payment = await this.grantAccessRepository.findById(paymentId);
    if (!payment)
      throw new NotFoundException("Payment not found");

    const deleted = await this.grantAccessRepository.deletePayment(paymentId);
    if (!deleted)
      throw new Error("Failed to delete payment");

    return {
      success: true,
      message: "Payment deleted successfully",
      deletedPayment: {
        id: deleted._id,
        agentId: deleted.agentId,
        amount: deleted.payment?.amount,
      },
    };
  }

  async getPaymentDeletionHistory(paymentId: string): Promise<any> {
    return await this.grantAccessRepository.getPaymentDeletionHistory(
      paymentId,
    );
  }

  /**
   * Get monthly income analytics
   */
  async getMonthlyIncomeAnalytics(year?: number): Promise<any> {
    logger.info({ year }, "Fetching monthly income analytics");

    const monthlyData = await this.grantAccessRepository.getMonthlyIncome(year);

    logger.info({ count: monthlyData.length }, "Monthly income data retrieved");

    return monthlyData;
  }

  /**
   * Get detailed income for specific month
   */
  async getMonthlyIncomeDetail(year: number, month: number): Promise<any> {
    logger.info({ year, month }, "Fetching monthly income details");

    if (month < 1 || month > 12) {
      throw new BadRequestException("Month must be between 1 and 12");
    }

    const detail = await this.grantAccessRepository.getMonthlyIncomeDetail(
      year,
      month,
    );

    logger.info({ year, month }, "Monthly income details retrieved");

    return detail;
  }

  /**
   * Get income for date range
   */
  async getIncomeByDateRange(startDate: string, endDate: string): Promise<any> {
    logger.info({ startDate, endDate }, "Fetching income for date range");

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException("Invalid date format. Use YYYY-MM-DD");
    }

    if (start > end) {
      throw new BadRequestException("Start date must be before end date");
    }

    const range = await this.grantAccessRepository.getIncomeByDateRange(
      start,
      end,
    );

    logger.info({ startDate, endDate }, "Income range retrieved");

    return range;
  }

  /**
   * Get yearly income
   */
  async getYearlyIncome(year: number): Promise<any> {
    logger.info({ year }, "Fetching yearly income");

    const yearly = await this.grantAccessRepository.getYearlyIncome(year);

    logger.info({ year }, "Yearly income retrieved");

    return yearly;
  }

  /**
   * Get specific payment details with all related data
   * Admin can view payment info + pre-market listing + agent info + renter info
   */
  async getPaymentDetailsForAdmin(paymentId: string): Promise<any> {
    logger.info({ paymentId }, "Admin fetching payment details");

    const paymentDetails
      = await this.grantAccessRepository.getPaymentDetailsById(paymentId);

    if (!paymentDetails) {
      logger.warn({ paymentId }, "Payment not found");
      throw new NotFoundException("Payment details not found");
    }

    logger.info(
      { paymentId, agentId: paymentDetails.agent.userId },
      "Payment details retrieved successfully",
    );

    return paymentDetails;
  }

  private async notifyRenterOpportunityForFreeMatch(
    grantAccess: IGrantAccessRequest,
    preMarketRequest: IPreMarketRequest | null,
  ): Promise<void> {
    if (
      !preMarketRequest
      || grantAccess.representation_type === "owner_representation"
    ) {
      return;
    }

    const renter = await this.renterRepository.findRenterWithReferrer(
      preMarketRequest.renterId.toString(),
    );
    if (!renter?.email || !renter.fullName) {
      return;
    }

    const matchingAgentId = grantAccess.agentId.toString();
    const matchingAgentUser = await this.userRepository.findById(matchingAgentId);
    if (!matchingAgentUser?.email) {
      return;
    }

    const referredByAgent = renter.referredByAgentId as
      | string
      | { _id?: string; fullName?: string; email?: string; phoneNumber?: string }
      | undefined;
    const referralAgentFromRequest = preMarketRequest.referralAgentId as
      | string
      | { _id?: string }
      | undefined;

    let registeredAgentId: string | null = null;
    if (typeof referralAgentFromRequest === "string") {
      registeredAgentId = referralAgentFromRequest;
    }
    else if (referralAgentFromRequest?._id) {
      registeredAgentId = referralAgentFromRequest._id.toString();
    }
    else if (typeof referredByAgent === "string") {
      registeredAgentId = referredByAgent;
    }
    else if (referredByAgent?._id) {
      registeredAgentId = referredByAgent._id.toString();
    }

    const [registeredAgentUser, registeredAgentProfile] = await Promise.all([
      registeredAgentId ? this.userRepository.findById(registeredAgentId) : null,
      registeredAgentId ? this.agentRepository.findByUserId(registeredAgentId) : null,
    ]);
    const matchingAgentProfile
      = await this.agentRepository.findByUserId(matchingAgentId);

    const registeredAgentFullName
      = registeredAgentUser?.fullName
        || (typeof referredByAgent === "object" ? referredByAgent?.fullName : "")
        || "Agent";
    const registeredAgentEmail
      = registeredAgentUser?.email
        || (typeof referredByAgent === "object" ? referredByAgent?.email : "")
        || "support@beforelisted.com";
    const registeredAgentPhone
      = registeredAgentUser?.phoneNumber
        || (typeof referredByAgent === "object" ? referredByAgent?.phoneNumber : "")
        || "N/A";
    const registeredAgentTitle
      = registeredAgentProfile?.title || "Licensed Real Estate Agent";
    const registeredAgentBrokerage
      = registeredAgentProfile?.brokerageName || "BeforeListed";
    const isRegisteredAgentMatch
      = (registeredAgentId && registeredAgentId === matchingAgentId)
        || (matchingAgentUser.email
          && registeredAgentEmail
          && matchingAgentUser.email.toLowerCase()
          === registeredAgentEmail.toLowerCase());

    if (isRegisteredAgentMatch) {
      const result
        = await emailService.sendRenterOpportunityFoundByRegisteredAgent({
          to: renter.email,
          renterName: renter.fullName,
          requestScope: preMarketRequest.scope,
          registeredAgentFullName,
          registeredAgentTitle,
          registeredAgentBrokerage,
          registeredAgentEmail,
          registeredAgentPhone,
          opportunityDetails: grantAccess.opportunityDetails,
          brokerFee: grantAccess.brokerFee,
        });

      if (!result.success) {
        logger.warn(
          {
            grantAccessId: grantAccess._id,
            renterEmail: renter.email,
            error: result.error,
          },
          "Registered-agent opportunity email failed to send",
        );
      }
      return;
    }

    const requestId = preMarketRequest._id?.toString()
      || grantAccess.preMarketRequestId.toString();
    const alreadyMatched
      = await this.preMarketRepository.shouldDisplayMatchedScopeForRequest(
        requestId,
        { excludeGrantAccessId: grantAccess._id },
      );
    const requestScope = resolveRenterOpportunityEmailScope(
      preMarketRequest.scope,
      alreadyMatched,
    );

    const ccEmails = [registeredAgentEmail, matchingAgentUser.email]
      .filter((email): email is string => Boolean(email && email.trim()))
      .map(email => email.trim())
      .filter(
        (email, index, list) =>
          list.findIndex(item => item.toLowerCase() === email.toLowerCase())
          === index,
      )
      .filter(email => email.toLowerCase() !== renter.email.toLowerCase());

    const otherAgentEmailResult
      = await emailService.sendRenterOpportunityFoundByOtherAgent({
        to: renter.email,
        renterName: renter.fullName,
        cc: ccEmails.length > 0 ? ccEmails : undefined,
        replyTo: registeredAgentEmail || "support@beforelisted.com",
        requestScope,
        matchedAgentFullName:
          matchingAgentUser.fullName || matchingAgentUser.email || "N/A",
        matchedAgentTitle:
          matchingAgentProfile?.title || "Licensed Real Estate Agent",
        matchedAgentBrokerageName: matchingAgentProfile?.brokerageName || "N/A",
        matchedAgentEmail: matchingAgentUser.email || "N/A",
        matchedAgentPhone: matchingAgentUser.phoneNumber || "N/A",
        matchedAgentDisclosureLink: matchingAgentProfile?.disclosureLink || null,
        opportunityDetails: grantAccess.opportunityDetails,
      });

    if (!otherAgentEmailResult.success) {
      logger.warn(
        {
          grantAccessId: grantAccess._id,
          renterEmail: renter.email,
          error: otherAgentEmailResult.error,
        },
        "Non-registered-agent opportunity email failed to send",
      );
    }
  }
}
