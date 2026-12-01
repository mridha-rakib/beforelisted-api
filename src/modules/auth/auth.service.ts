// file: src/modules/auth/auth.service.ts

import {
  MESSAGES,
  ROLES,
  SYSTEM_DEFAULT_ADMIN,
  SYSTEM_DEFAULT_AGENT,
} from "@/constants/app.constants";
import { env } from "@/env";
import { logger } from "@/middlewares/pino-logger";
import { AgentProfile } from "@/modules/agent/agent.model";
import { User } from "@/modules/user/user.model";
import { crmRegistrationEventId, CrmRegistrationOutbox, CrmRegistrationOutboxRepository } from "@/services/crm-registration-outbox.service";
import { emailSiteUrl, siteOrigin } from "@/services/email-branding";
import { EmailService } from "@/services/email.service";
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from "@/utils/app-error.utils";
import { comparePassword, hashPassword } from "@/utils/password.utils";

import type { IAgentProfile } from "../agent/agent.interface.js";
import type { AgentProfileResponse } from "../agent/agent.type.js";
import type {
  IResendOTPRequest,
  UserType,
} from "../email-verification/email-verification.types.js";
import type { IUser } from "../user/user.interface.js";
import type { UserResponse } from "../user/user.type.js";
import type {
  AuthServiceResponse,
  LoginPayload,
  ReferralInfo,
  VerifyEmailPayload,
} from "./auth.type.js";

import { AgentProfileRepository } from "../agent/agent.repository.js";
import { BlockedEmailService } from "../blocked-email/blocked-email.service.js";
import { EmailVerificationService } from "../email-verification/email-verification.service.js";
import { PasswordResetService } from "../password/password.service.js";
import { PreMarketService } from "../pre-market/pre-market.service.js";
import { ReferralService } from "../referral/referral.service.js";
import { RenterRepository } from "../renter/renter.repository.js";
import { UserService } from "../user/user.service.js";
import { AuthUtil } from "./auth.utils.js";

const AGENT_REGISTRATION_ADMIN_EMAIL = SYSTEM_DEFAULT_ADMIN.email;
const AGENT_REGISTRATION_SUPPORT_EMAIL = "support@beforelisted.com";
const AGENT_REGISTRATION_ALLOWED_ADMIN_EMAILS = new Set([
  AGENT_REGISTRATION_ADMIN_EMAIL.toLowerCase(),
  AGENT_REGISTRATION_SUPPORT_EMAIL.toLowerCase(),
]);

export class AuthService {
  private userService: UserService;
  private passwordResetService: PasswordResetService;
  private emailVerificationService: EmailVerificationService;
  private emailService: EmailService;
  private renterRepository: RenterRepository;
  private referralService: ReferralService;
  private preMarketService: PreMarketService;
  private blockedEmailService: BlockedEmailService;

  constructor() {
    this.userService = new UserService();
    this.passwordResetService = new PasswordResetService();
    this.emailService = new EmailService();
    this.emailVerificationService = new EmailVerificationService();
    this.renterRepository = new RenterRepository();
    this.referralService = new ReferralService();
    this.preMarketService = new PreMarketService();
    this.blockedEmailService = new BlockedEmailService();
  }

  /**
   * Authenticates admins, agents, and renters and returns session tokens plus role-specific context.
   * Expects email/password and may accept a referral code to repair legacy renter accounts with no referrer.
   * Can fail for blocked email, invalid credentials, inactive/unverified accounts, inactive agents, missing renter profile, or invalid referral repair.
   */
  async login(
    payload: LoginPayload,
    context?: { ipAddress?: string | null },
    options?: { requiredRole?: string },
  ): Promise<AuthServiceResponse> {
    await this.blockedEmailService.assertEmailNotBlocked(payload.email, {
      action: "login",
      ipAddress: context?.ipAddress,
    });

    const user = await this.userService.getUserByEmailWithPassword(
      payload.email,
    );
    let agentProfile: AgentProfileResponse | undefined;

    if (!user) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }

    let passwordVerified = false;
    if (options?.requiredRole) {
      // Role-restricted sign-in (the Admin portal). Credentials are checked
      // first so invalid credentials stay a 401 and never reveal the role;
      // valid credentials for another role are refused with 403 before any
      // token is generated or session cookie is set.
      passwordVerified = Boolean(
        user.password && await comparePassword(payload.password, user.password),
      );
      if (!passwordVerified) {
        throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
      }
      if (user.role !== options.requiredRole) {
        throw new ForbiddenException(MESSAGES.AUTH.ADMIN_ACCESS_REQUIRED);
      }
    }

    if (user.accountStatus === "inactive") {
      throw new UnauthorizedException(MESSAGES.AUTH.ACCOUNT_INACTIVE);
    }

    if (
      (user.role === ROLES.AGENT || user.role === ROLES.RENTER)
      && !user.emailVerified
    ) {
      throw new UnauthorizedException(MESSAGES.AUTH.EMAIL_NOT_VERIFIED);
    }

    if (user.role === ROLES.AGENT) {
      const agentRepository = new AgentProfileRepository();
      const profile = await agentRepository.findByUserId(user._id);
      if (!profile || profile.isActive === false) {
        throw new UnauthorizedException(MESSAGES.AUTH.ACCOUNT_INACTIVE);
      }
      agentProfile = this.toAgentProfileResponse(profile);
    }

    // Verify password
    if (!passwordVerified) {
      if (!user.password) {
        throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
      }

      const isPasswordValid = await comparePassword(
        payload.password,
        user.password,
      );

      if (!isPasswordValid) {
        throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
      }
    }

    let referralInfo: ReferralInfo | undefined;

    if (user.role === ROLES.RENTER) {
      let renter = await this.renterRepository.findRenterWithReferrer(
        user._id.toString(),
      );

      if (!renter) {
        throw new NotFoundException("Renter profile not found");
      }

      const hasReferrer = Boolean(
        renter.referredByAgentId || renter.referredByAdminId,
      );

      if (!hasReferrer) {
        if (!payload.referralCode) {
          const defaultReferralAgent
            = await this.getDefaultReferralAgentForError();

          throw new UnauthorizedException(
            "No referral is associated with your account. Please provide a valid agent or admin referral code to continue.",
            undefined,
            { defaultReferralAgent },
          );
        }

        const referrer = await this.referralService.validateReferralCode(
          payload.referralCode,
        );

        const registrationType
          = referrer.role === ROLES.ADMIN ? "admin_referral" : "agent_referral";

        await this.renterRepository.assignReferralByUserId(
          user._id.toString(),
          {
            registrationType,
            referrerId: referrer._id.toString(),
          },
        );
        await this.preMarketService.syncRequestOwnershipForRenter(
          user._id.toString(),
        );
        await this.referralService.recordReferral(referrer._id.toString());

        logger.info(
          {
            renterUserId: user._id.toString(),
            referrerId: referrer._id.toString(),
            registrationType,
          },
          "Renter referral was reassigned during login",
        );

        renter = await this.renterRepository.findRenterWithReferrer(
          user._id.toString(),
        );
        if (!renter) {
          throw new NotFoundException("Renter profile not found");
        }
      }
      else if (payload.referralCode) {
        const currentReferrer
          = renter.registrationType === "agent_referral"
            ? (renter.referredByAgentId as any)
            : renter.registrationType === "admin_referral"
              ? (renter.referredByAdminId as any)
              : null;
        const currentReferralCode
          = currentReferrer && typeof currentReferrer === "object"
            ? currentReferrer.referralCode || null
            : null;

        if (
          !currentReferralCode
          || currentReferralCode !== payload.referralCode
        ) {
          logger.info(
            {
              renterUserId: user._id.toString(),
              existingReferralCode: currentReferralCode,
              suppliedReferralCode: payload.referralCode,
              registrationType: renter.registrationType,
            },
            "Skipping supplied renter referral code because the account already has a referral",
          );
        }
      }

      if (renter?.registrationType === "agent_referral") {
        const referrer = renter.referredByAgentId as any;
        if (referrer) {
          const referrerId
            = referrer?._id?.toString?.()
              ?? (typeof referrer === "string" ? referrer : null);
          let referrerTitle: string | null = null;
          let referrerBrokerageName: string | null = null;

          if (referrerId) {
            const agentRepository = new AgentProfileRepository();
            const agentProfile = await agentRepository.findByUserId(referrerId);
            referrerTitle = agentProfile?.title ?? null;
            referrerBrokerageName = agentProfile?.brokerageName ?? null;
            const referrerActivationLink = agentProfile?.activationLink ?? null;

            referralInfo = {
              registrationType: "agent_referral",
              referrer: {
                id: referrerId ?? String(referrer),
                role: "Agent",
                fullName: referrer.fullName ?? null,
                title: referrerTitle,
                brokerageName: referrerBrokerageName,
                activationLink: referrerActivationLink,
                email: referrer.email ?? null,
                phoneNumber: referrer.phoneNumber ?? null,
                referralCode: referrer.referralCode ?? null,
              },
            };
          }
          else {
            referralInfo = {
              registrationType: "agent_referral",
              referrer: {
                id: referrerId ?? String(referrer),
                role: "Agent",
                fullName: referrer.fullName ?? null,
                title: referrerTitle,
                brokerageName: referrerBrokerageName,
                activationLink: null,
                email: referrer.email ?? null,
                phoneNumber: referrer.phoneNumber ?? null,
                referralCode: referrer.referralCode ?? null,
              },
            };
          }
        }
      }
      else if (renter?.registrationType === "admin_referral") {
        const referrer = renter.referredByAdminId as any;
        if (referrer) {
          let assignedAgentTitle: string | null = null;
          let assignedAgentBrokerageName: string | null = null;
          let assignedAgentActivationLink: string | null = null;
          const assignedAgentId
            = renter.referredByAgentId
              && typeof renter.referredByAgentId === "object"
              ? renter.referredByAgentId._id?.toString?.() || null
              : typeof renter.referredByAgentId === "string"
                ? renter.referredByAgentId
                : null;

          if (assignedAgentId) {
            const agentRepository = new AgentProfileRepository();
            const assignedAgentProfile
              = await agentRepository.findByUserId(assignedAgentId);

            assignedAgentTitle
              = assignedAgentProfile?.title || SYSTEM_DEFAULT_AGENT.title;
            assignedAgentBrokerageName
              = assignedAgentProfile?.brokerageName
                || SYSTEM_DEFAULT_AGENT.brokerageName;
            assignedAgentActivationLink
              = assignedAgentProfile?.activationLink || null;
          }
          else {
            const defaultAgent = await this.getDefaultReferralAgentForError();
            assignedAgentTitle = defaultAgent.title;
            assignedAgentBrokerageName = defaultAgent.brokerageName;
            assignedAgentActivationLink = defaultAgent.activationLink;
          }

          referralInfo = {
            registrationType: "admin_referral",
            referrer: {
              id: referrer._id?.toString() ?? String(referrer),
              role: "Admin",
              fullName: referrer.fullName ?? null,
              title: assignedAgentTitle,
              brokerageName: assignedAgentBrokerageName,
              activationLink: assignedAgentActivationLink,
              email: referrer.email ?? null,
              phoneNumber: referrer.phoneNumber ?? null,
              referralCode: referrer.referralCode ?? null,
            },
          };
        }
      }
    }

    // Update last login only after all renter-specific access checks pass
    await this.userService.updateLastLogin(user._id.toString());

    // Generate tokens
    const tokens = this.generateTokens(user);

    return {
      user: this.userService.toUserResponse(user),
      tokens,
      mustChangePassword: user.mustChangePassword || false,
      ...(user.role === ROLES.AGENT
        ? {
            title: agentProfile?.title ?? null,
            activationLink: agentProfile?.activationLink ?? null,
            loginLink: emailSiteUrl("/login"),
          }
        : {}),
      ...(agentProfile ? { agentProfile } : {}),
      ...(referralInfo ? { referralInfo } : {}),
    };
  }

  /**
   * Verifies a pending email OTP and activates the email-verified state for the user.
   * Expects an email/code pair from the verification form and resolves agent/renter follow-up notifications.
   * Can fail when the OTP is invalid/expired or the user no longer exists; notification/email failures are logged non-blockingly.
   */
  async verifyEmail(payload: VerifyEmailPayload): Promise<{
    message: string;
    user: UserResponse;
    role: string;
    title?: string | null;
    activationLink?: string | null;
  }> {
    const result = await this.emailVerificationService.verifyOTP({
      email: payload.email,
      code: payload.code,
    }, async (otp, session) => {
      const user = await User.findByIdAndUpdate(otp.userId, { $set: { emailVerified: true, accountStatus: "active" }, $unset: { emailVerificationToken: "", emailVerificationExpiresAt: "" } }, { new: true, session });
      if (!user)
        throw new NotFoundException(MESSAGES.USER.USER_NOT_FOUND);
      if (user.role !== ROLES.RENTER)
        return;
      const event = await CrmRegistrationOutbox.findById(crmRegistrationEventId(user._id.toString())).session(session).lean();
      if (!event || event.state !== "waiting_verification")
        return;
      const profile = await AgentProfile.findOne({ userId: event.agentUserId }).session(session).lean();
      const recipient = profile?.secondaryEmailIsCrm && profile.secondaryEmail?.trim() ? profile.secondaryEmail.trim() : null;
      if (!await new CrmRegistrationOutboxRepository().resolveEligibility(user._id.toString(), recipient, session))
        throw new Error("CRM eligibility transition failed");
    });

    const user = await this.userService.getUserByEmail(payload.email);
    if (!user) {
      throw new NotFoundException(MESSAGES.USER.USER_NOT_FOUND);
    }

    const updatedUser
      = String(result.userType).toLowerCase() === "renter" && user.emailVerified
        ? user
        : (await this.userService.markEmailAsVerified(result.userId)) || user;
    const userResponse = this.userService.toUserResponse(updatedUser);
    let agentTitle: string | null = null;
    let agentActivationLink: string | null = null;
    let renterRegisteredAgent:
      | {
        fullName?: string;
        title?: string;
        brokerage?: string;
        email?: string;
      }
      | undefined;
    let renterPurchaseTimeline: string | undefined;

    const verifiedRole = this.normalizeVerifiedRole(result.userType, user.role);

    logger.info(
      { userId: result.userId, userType: result.userType, verifiedRole },
      "Email verified and user marked",
    );

    if (verifiedRole === ROLES.AGENT) {
      const agentRepository = new AgentProfileRepository();
      const agentProfile = await agentRepository.findByUserId(user._id);
      agentTitle = agentProfile?.title ?? null;
      agentActivationLink = agentProfile?.activationLink ?? null;

      const { NotificationService }
        = await import("../notification/notification.service.js");
      const notificationService = new NotificationService();

      try {
        await notificationService.notifyAdminsAgentPendingApproval({
          agentId: user._id.toString(),
          agentEmail: user.email,
          agentName: user.fullName,
          licenseNumber: user.referralCode || "N/A",
        });
      }
      catch (error) {
        logger.error(
          { error, userId: user._id },
          "Failed to send agent approval notification",
        );
      }

      const adminEmail = this.resolveAgentRegistrationAdminEmail();
      const nameParts = user.fullName?.trim().split(/\s+/).filter(Boolean);
      const agentFirstName = nameParts?.[0] || user.fullName || "Agent";
      const agentLastName = nameParts?.slice(1).join(" ") || "";
      const registrationDate = this.formatEasternTime(
        user.createdAt ? new Date(user.createdAt) : new Date(),
      );
      const agentTitleForAdminEmail = agentProfile?.title || "N/A";
      const agentBrokerageForAdminEmail = agentProfile?.brokerageName || "N/A";
      const agentPhoneNumber = user.phoneNumber || "N/A";
      const agentRegistrationLink
        = user.referralLink
          || (user.referralCode
            ? emailSiteUrl(`/signup/renter?ref=${encodeURIComponent(user.referralCode)}`)
            : "N/A");

      try {
        const emailResult
          = await this.emailService.sendAgentRegistrationVerifiedAdminNotification(
            {
              to: adminEmail,
              agentFirstName,
              agentLastName,
              agentTitle: agentTitleForAdminEmail,
              agentBrokerage: agentBrokerageForAdminEmail,
              agentEmail: user.email,
              agentPhoneNumber,
              registrationDate,
              agentRegistrationLink,
            },
          );

        if (!emailResult.success) {
          logger.warn(
            {
              userId: user._id,
              adminEmail,
              agentEmail: user.email,
              error: emailResult.error,
            },
            "Agent registration verified admin email failed to send",
          );
        }
      }
      catch (error) {
        logger.error(
          { error, userId: user._id },
          "Failed to send agent registration verified email to admin",
        );
      }
    }

    if (verifiedRole === ROLES.RENTER) {
      try {
        const renter = await this.renterRepository.findRenterWithReferrer(
          user._id.toString(),
        );
        const savedPurchaseTimeline = renter?.questionnaire?.purchaseTimeline?.trim();
        renterPurchaseTimeline
          = renter?.questionnaire?.buyerSpecialistNeeded === true
            && savedPurchaseTimeline
            ? savedPurchaseTimeline
            : undefined;

        const referredAgent = renter?.referredByAgentId as any;
        const referredAgentId
          = referredAgent?._id?.toString?.()
            ?? (typeof renter?.referredByAgentId === "string"
              ? renter.referredByAgentId
              : null);

        if (referredAgentId) {
          try {
            await this.emailService.dispatchCrmOutbox(user._id.toString());
          }
          catch {
            logger.warn({ userId: user._id, code: "CRM_DISPATCH_DEFERRED" }, "CRM delivery requires outbox review; continuing verified-registration welcome preparation");
          }
          const agentRepository = new AgentProfileRepository();
          const agentProfile
            = await agentRepository.findByUserId(referredAgentId);
          const agentUser = referredAgent?.email
            ? null
            : await this.userService.getById(referredAgentId);

          renterRegisteredAgent = {
            fullName:
              referredAgent?.fullName
              || agentUser?.fullName
              || "Your Registered Agent",
            title: agentProfile?.title || "Licensed Real Estate Agent",
            brokerage: agentProfile?.brokerageName || "BeforeListed",
            email: referredAgent?.email || agentUser?.email || undefined,
          };
        }
      }
      catch (error) {
        logger.warn(
          { error, userId: user._id },
          "Failed to resolve renter referral and registered agent details",
        );
      }

      const adminEmail = env.ADMIN_EMAIL;
      if (!adminEmail) {
        logger.warn("ADMIN_EMAIL not configured in environment");
      }
      else {
        const nameParts = user.fullName?.trim().split(/\s+/).filter(Boolean);
        const renterFirstName = nameParts?.[0] || user.fullName || "Renter";
        const renterLastName = nameParts?.slice(1).join(" ") || "";
        const registrationDate = this.formatEasternTime(
          user.createdAt ? new Date(user.createdAt) : new Date(),
        );

        try {
          await this.emailService.sendRenterRegistrationVerifiedAdminNotification(
            {
              to: adminEmail,
              secondaryEventId: `renter-registration-verified:${user._id.toString()}`,
              renterName:
                user.fullName || `${renterFirstName} ${renterLastName}`.trim(),
              renterPhone: user.phoneNumber || "N/A",
              renterEmail: user.email,
              registrationDate,
              registeredAgentName: renterRegisteredAgent?.fullName || "N/A",
              registeredAgentBrokerage:
                renterRegisteredAgent?.brokerage || "N/A",
              registeredAgentEmail: renterRegisteredAgent?.email,
              purchaseTimeline: renterPurchaseTimeline,
            },
          );
        }
        catch (error) {
          logger.error(
            { error, userId: user._id },
            "Failed to send renter registration verified email to admin",
          );
        }
      }
    }

    await this.emailService.sendWelcomeEmail({
      to: user.email,
      userName: user.fullName,
      userType: verifiedRole,
      loginLink: emailSiteUrl("/login"),
      isPasswordAutoGenerated: user.passwordAutoGenerated,
      temporaryPassword: undefined,
      registeredAgent:
        verifiedRole === ROLES.RENTER ? renterRegisteredAgent : undefined,
    });

    if (
      verifiedRole === ROLES.RENTER
      && renterRegisteredAgent?.email?.toLowerCase()
      === SYSTEM_DEFAULT_AGENT.email.toLowerCase()
    ) {
      logger.info(
        {
          userId: user._id,
          email: user.email,
          registeredAgentEmail: renterRegisteredAgent.email,
        },
        "Triggering moving discount codes email after renter OTP verification",
      );

      const movingDiscountEmailResult
        = await this.emailService.sendMovingDiscountCodesEmail({
          to: user.email,
          renterName: user.fullName,
        });

      if (movingDiscountEmailResult.skipped) {
        logger.info(
          {
            userId: user._id,
            email: user.email,
          },
          "Moving discount codes email remains paused after renter OTP verification",
        );
      }
      else if (movingDiscountEmailResult.success) {
        logger.info(
          {
            userId: user._id,
            email: user.email,
            messageId: movingDiscountEmailResult.messageId,
          },
          "Moving discount codes email sent after renter OTP verification",
        );
      }
      else {
        logger.warn(
          {
            userId: user._id,
            email: user.email,
            error: movingDiscountEmailResult.error,
          },
          "Moving discount codes email failed after renter OTP verification",
        );
      }
    }
    else if (verifiedRole === ROLES.RENTER) {
      logger.info(
        {
          userId: user._id,
          email: user.email,
          registeredAgentEmail: renterRegisteredAgent?.email ?? null,
        },
        "Skipping moving discount codes email for non-default registered agent",
      );
    }

    return {
      message: MESSAGES.AUTH.EMAIL_VERIFIED_SUCCESS,
      user: userResponse,
      role: userResponse.role,
      ...(userResponse.role === ROLES.AGENT
        ? { title: agentTitle, activationLink: agentActivationLink }
        : {}),
    };
  }

  /**
   * Request password reset
   */
  async requestPasswordReset(
    email: string,
  ): Promise<{ message: string; expiresAt?: Date; expiresInMinutes?: number }> {
    const user = await this.userService.getUserByEmail(email);

    if (!user) {
      return { message: MESSAGES.AUTH.PASSWORD_RESET_OTP_SENT };
    }

    // Step 2: Generate OTP using password reset service
    const result = await this.passwordResetService.requestPasswordReset(
      user._id.toString(),
      user.email,
      user.fullName,
    );

    logger.info(
      { userId: user._id, email: user.email },
      "Password reset requested",
    );

    return result;
  }

  /**
   * Verify password reset OTP
   */
  async verifyPasswordOTP(
    email: string,
    otp: string,
  ): Promise<{ message: string }> {
    // Step 1: Find user
    const user = await this.userService.getUserByEmail(email);

    if (!user) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }

    // Step 2: Verify OTP
    const result = await this.passwordResetService.verifyOTP(
      user._id.toString(),
      otp,
    );

    logger.info({ userId: user._id, email }, "Password reset OTP verified");

    return result;
  }

  /**
   * Verify OTP
   */
  async verifyOTP(email: string, otp: string): Promise<{ message: string }> {
    const user = await this.userService.getUserByEmail(email);

    if (!user) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }

    // ✅ FIXED: Use PasswordResetService.verifyOTP() which handles all logic
    return this.passwordResetService.verifyOTP(user._id.toString(), otp);
  }

  /**
   * Reset password with OTP
   */
  async resetPassword(
    email: string,
    otp: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    // Step 1: Find user
    const user = await this.userService.getUserByEmail(email);

    if (!user) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }

    // Step 2: Verify OTP again (double check)
    await this.passwordResetService.verifyOTP(user._id.toString(), otp);

    // Step 3: Hash new password
    const hashedPassword = await hashPassword(newPassword);

    // Step 4: Update user password
    await this.userService.updatePassword(user._id.toString(), hashedPassword);

    // Step 5: Mark OTP as used
    await this.passwordResetService.markOTPAsUsed(user._id.toString());

    // Step 6: Clean up all reset OTPs for this user
    await this.passwordResetService.deleteUserOTPs(user._id.toString());

    // Step 7: Send security notification email
    await this.emailService.sendPasswordResetConfirmation(
      user.fullName,
      user.email,
    );

    logger.info(
      { userId: user._id, email },
      "Password reset successfully completed",
    );

    // Step 8: Log out user from all devices (invalidate all tokens)
    // This is optional - you can skip if not implemented yet
    // await this.authTokenService.revokeAllTokensForUser(user._id.toString());

    return {
      message:
        "Password reset successfully. Please log in with your new password.",
    };
  }

  /**
   * Resend password reset OTP
   */
  async resendPasswordOTP(
    email: string,
  ): Promise<{ message: string; expiresAt?: Date; expiresInMinutes?: number }> {
    const user = await this.userService.getUserByEmail(email);

    if (!user) {
      return {
        message:
          "If an account exists, a password reset code will be sent to the email address",
      };
    }

    const result = await this.passwordResetService.requestPasswordReset(
      user._id.toString(),
      user.email,
      user.fullName,
    );

    logger.info({ userId: user._id, email }, "Password reset OTP resent");

    return result;
  }

  /**
   * Refresh access token
   */
  async refreshAccessToken(
    refreshToken: string,
    options?: { requiredRole?: string },
  ): Promise<{ accessToken: string }> {
    let accessToken: string;
    let role: string;
    try {
      const payload = AuthUtil.verifyRefreshToken(refreshToken);

      const user = await this.userService.getById(payload.userId);

      if (!user) {
        throw new UnauthorizedException(MESSAGES.AUTH.REFRESH_TOKEN_INVALID);
      }

      if (user.accountStatus !== "active") {
        throw new UnauthorizedException(MESSAGES.AUTH.ACCOUNT_INACTIVE);
      }

      await this.blockedEmailService.assertEmailNotBlocked(user.email);

      if (user.role === ROLES.AGENT) {
        const agentRepository = new AgentProfileRepository();
        const agentProfile = await agentRepository.findByUserId(user._id);
        if (!agentProfile || agentProfile.isActive === false) {
          throw new UnauthorizedException(MESSAGES.AUTH.ACCOUNT_INACTIVE);
        }
      }

      role = user.role;
      accessToken = AuthUtil.generateAccessToken({
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
        emailVerified: user.emailVerified,
      });
    }
    catch {
      throw new UnauthorizedException(MESSAGES.AUTH.REFRESH_TOKEN_INVALID);
    }

    // The refresh cookie is shared by every BeforeListed frontend on the API
    // host, so a renter or agent session must not be upgraded into an Admin
    // portal session. No token is issued, and the cookie is left untouched so
    // the user's own portal session keeps working.
    if (options?.requiredRole && role !== options.requiredRole) {
      throw new ForbiddenException(MESSAGES.AUTH.ADMIN_ACCESS_REQUIRED);
    }

    return { accessToken };
  }

  /**
   * Generate JWT tokens
   */
  private generateTokens(user: IUser): {
    accessToken: string;
    refreshToken: string;
    expiresIn: string;
  } {
    const accessToken = AuthUtil.generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      accountStatus: user.accountStatus,
      emailVerified: user.emailVerified,
    });

    const refreshToken = AuthUtil.generateRefreshToken(user._id.toString());

    return {
      accessToken,
      refreshToken,
      expiresIn: "7d",
    };
  }

  /**
   * Resend verification code
   */
  async resendVerificationCode(
    request: Partial<IResendOTPRequest>,
  ): Promise<{ message: string }> {
    // Find user first
    const user = await this.userService.getUserByEmail(request.email!);

    if (!user) {
      return {
        message: "If an account exists, a verification code will be sent",
      };
    }

    if (user.emailVerified) {
      throw new BadRequestException("Email already verified");
    }

    // Step 3: Get userType (from request or user.role)
    const userType = (request.userType || user.role) as UserType;
    const userName = request.userName || user.fullName;

    // Step 4: Call email verification service to resend OTP
    const result = await this.emailVerificationService.resendOTP({
      email: request.email!,
      userType,
      userName,
    });

    logger.info(
      {
        email: request.email,
        userType,
        userId: user._id,
      },
      "Verification code resend initiated",
    );

    return { message: result.message };
  }

  /**
   * Logout user (clear tokens and sessions)
   *  Required by auth controller
   */
  async logout(token: string, userId: string): Promise<{ message: string }> {
    try {
      logger.info(
        { userId, token: `${token.substring(0, 20)}...` },
        "User logged out",
      );

      // [TODO]:
      // Optional: Add token blacklist logic here if implemented
      // await this.authTokenService.revokeToken(token);

      return { message: "Logged out successfully" };
    }
    catch (error) {
      logger.error({ error, userId }, "Logout failed");
      throw new BadRequestException("Logout failed");
    }
  }

  /**
   * Change password for authenticated user
   */

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    // Step 1: Get user by ID (including password field)
    const user = await this.userService.getUserByIdWithPassword(userId);

    if (!user) {
      throw new NotFoundException(MESSAGES.USER.USER_NOT_FOUND);
    }

    // Step 2: Verify current password matches
    const isPasswordValid = await comparePassword(
      currentPassword,
      user.password!,
    );

    if (!isPasswordValid) {
      logger.warn(
        { userId },
        "Invalid current password attempt for password change",
      );
      throw new UnauthorizedException("Current password is incorrect");
    }

    // Step 3: Hash new password
    const hashedPassword = await hashPassword(newPassword);

    // Step 4: Update user password in database
    await this.userService.updatePassword(userId, hashedPassword);

    // Step 5: Invalidate all refresh tokens (force re-login everywhere)
    await this.userService.invalidateAllRefreshTokens(userId);

    // Step 6: Send password change confirmation email
    await this.userService.notifyPasswordChange(
      user.email,
      user.fullName,
      new Date(),
    );

    logger.info({ userId, email: user.email }, "Password changed successfully");

    return {
      message:
        "Password changed successfully. Please login again with your new password.",
    };
  }

  private formatEasternTime(date: Date): string {
    return date.toLocaleString("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  private normalizeVerifiedRole(
    otpUserType: string,
    currentUserRole: string,
  ): string {
    const normalizedOtpUserType = otpUserType?.trim().toLowerCase();
    const normalizedCurrentUserRole = currentUserRole?.trim().toLowerCase();

    if (
      normalizedOtpUserType === ROLES.AGENT.toLowerCase()
      || normalizedCurrentUserRole === ROLES.AGENT.toLowerCase()
    ) {
      return ROLES.AGENT;
    }

    if (
      normalizedOtpUserType === ROLES.RENTER.toLowerCase()
      || normalizedCurrentUserRole === ROLES.RENTER.toLowerCase()
    ) {
      return ROLES.RENTER;
    }

    return currentUserRole || otpUserType;
  }

  private resolveAgentRegistrationAdminEmail(): string {
    const configuredAdminEmail = env.ADMIN_EMAIL?.trim();

    if (
      configuredAdminEmail
      && AGENT_REGISTRATION_ALLOWED_ADMIN_EMAILS.has(
        configuredAdminEmail.toLowerCase(),
      )
    ) {
      return configuredAdminEmail;
    }

    if (configuredAdminEmail) {
      logger.warn(
        {
          configuredAdminEmail,
          fallbackAdminEmail: AGENT_REGISTRATION_ADMIN_EMAIL,
        },
        "Using BeforeListed admin inbox for agent registration verified email",
      );
    }

    return AGENT_REGISTRATION_ADMIN_EMAIL;
  }

  private async getDefaultReferralAgentForError(): Promise<{
    id: string | null;
    role: "Agent";
    fullName: string | null;
    title: string | null;
    brokerageName: string | null;
    activationLink: string | null;
    email: string | null;
    phoneNumber: string | null;
    referralCode: string | null;
    referralLink: string | null;
    loginLink: string | null;
  }> {
    const baseUrl = siteOrigin();
    const buildReferralLink = (referralCode: string | null) =>
      referralCode
        ? `${baseUrl}/signup/renter?ref=${encodeURIComponent(referralCode)}`
        : null;
    const buildLoginLink = (referralCode: string | null) =>
      referralCode
        ? `${baseUrl}/signin?ref=${encodeURIComponent(referralCode)}`
        : null;

    const fallbackReferralCode = null;

    const fallback = {
      id: null,
      role: "Agent" as const,
      fullName: SYSTEM_DEFAULT_AGENT.fullName,
      title: SYSTEM_DEFAULT_AGENT.title,
      brokerageName: SYSTEM_DEFAULT_AGENT.brokerageName,
      activationLink: null,
      email: SYSTEM_DEFAULT_AGENT.email,
      phoneNumber: SYSTEM_DEFAULT_AGENT.phoneNumber,
      referralCode: fallbackReferralCode,
      referralLink: buildReferralLink(fallbackReferralCode),
      loginLink: buildLoginLink(fallbackReferralCode),
    };

    try {
      const defaultAgentUser = await this.userService.getUserByEmail(
        SYSTEM_DEFAULT_AGENT.email,
      );

      if (!defaultAgentUser || defaultAgentUser.role !== ROLES.AGENT) {
        return fallback;
      }

      const agentRepository = new AgentProfileRepository();
      const defaultAgentProfile = await agentRepository.findByUserId(
        defaultAgentUser._id,
      );

      return {
        id: defaultAgentUser._id?.toString() ?? null,
        role: "Agent",
        fullName: defaultAgentUser.fullName || SYSTEM_DEFAULT_AGENT.fullName,
        title: defaultAgentProfile?.title || SYSTEM_DEFAULT_AGENT.title,
        brokerageName:
          defaultAgentProfile?.brokerageName
          || SYSTEM_DEFAULT_AGENT.brokerageName,
        activationLink: defaultAgentProfile?.activationLink || null,
        email: defaultAgentUser.email || SYSTEM_DEFAULT_AGENT.email,
        phoneNumber:
          defaultAgentUser.phoneNumber || SYSTEM_DEFAULT_AGENT.phoneNumber,
        referralCode: defaultAgentUser.referralCode || null,
        referralLink: buildReferralLink(defaultAgentUser.referralCode || null),
        loginLink: buildLoginLink(defaultAgentUser.referralCode || null),
      };
    }
    catch (error) {
      logger.warn(
        { error },
        "Failed to resolve default referral agent for no-referral login error",
      );
      return fallback;
    }
  }

  private toAgentProfileResponse(agent: IAgentProfile): AgentProfileResponse {
    return {
      _id: agent._id?.toString() ?? "",
      userInfo:
        agent.userId && (agent.userId as any)._id
          ? agent.userId
          : (agent.userId?.toString() ?? ""),
      licenseNumber: agent.licenseNumber,
      brokerageName: agent.brokerageName,
      secondaryEmail: agent.secondaryEmail,
      secondaryEmailIsCrm: Boolean(agent.secondaryEmail && agent.secondaryEmailIsCrm),
      title: agent.title,
      isActive: agent.isActive,
      activeAt: agent.activeAt,
      activationLink: agent.activationLink,
      totalRentersReferred: agent.totalRentersReferred,
      activeReferrals: agent.activeReferrals,
      emailSubscriptionEnabled: agent.emailSubscriptionEnabled !== false,
      acceptingRequests: agent.acceptingRequests !== false,
      acceptingRequestsToggledAt: agent.acceptingRequestsToggledAt,
      hasGrantAccess: agent.hasGrantAccess,
      lastAccessToggleAt: agent.lastAccessToggleAt,
      grantAccessCount: agent.grantAccessCount,
      totalMatches: agent.totalMatches,
      successfulMatches: agent.successfulMatches,
      profileImageUrl: (agent.userId as any)?.profileImageUrl ?? null,
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
    };
  }
}
