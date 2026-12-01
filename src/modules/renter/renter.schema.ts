// file: src/modules/renter/renter.schema.ts

import { z } from "zod";

import { MESSAGES } from "@/constants/app.constants";
import { logger } from "@/middlewares/pino-logger";
import { ReferralParser } from "@/utils/referral-parser.utils";

import { RenterUtil } from "./renter.utils.js";

const registrationFullName = z.string().min(2).max(100).refine(value => value.trim().split(/\s+/).filter(Boolean).length >= 2, "Please enter your first and last name");
const registrationPhone = z.string().trim().min(1, "Phone number is required").refine(value => !/[\r\n]/.test(value) && RenterUtil.validatePhoneNumber(value), "Enter a valid phone number");

// ============================================
// REGISTRATION SCHEMAS
// ============================================

/**
 * Agent Referral Renter Registration Schema
 */
export const agentReferralRenterRegisterSchema = z.object({
  body: z
    .object({
      email: z.email(MESSAGES.VALIDATION.INVALID_EMAIL),
      password: z.string().min(8, MESSAGES.VALIDATION.PASSWORD_TOO_SHORT),
      fullName: registrationFullName,
      phoneNumber: registrationPhone,
      referralCode: z
        .string()
        .regex(
          /^AGT-[A-Z0-9]{8}$/,
          "Invalid agent referral code format (must start with AGT-)",
        ),
    })
    .superRefine((data, ctx) => {
      if (!data.referralCode.startsWith("AGT-")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Invalid referral code type for agent referral",
          path: ["referralCode"],
        });
      }
    }),
});

/**
 * Admin Referral Renter Registration Schema (Passwordless)
 */
export const adminReferralRenterRegisterSchema = z.object({
  body: z
    .object({
      email: z.email(MESSAGES.VALIDATION.INVALID_EMAIL),
      fullName: registrationFullName,
      phoneNumber: registrationPhone,
      referralCode: z
        .string()
        .regex(
          /^ADM-[A-Z0-9]{8}$/,
          "Invalid admin referral code format (must start with ADM-)",
        ),
      questionnaire: z
        .object({
          lookingToPurchase: z.boolean().optional(),
          purchaseTimeline: z.string().optional(),
          buyerSpecialistNeeded: z.boolean().optional(),
          renterSpecialistNeeded: z.boolean().optional(),
        })
        .optional(),
    })
    .superRefine((data, ctx) => {
      if (!data.referralCode.startsWith("ADM-")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Invalid referral code type for admin referral",
          path: ["referralCode"],
        });
      }

      if (
        data.questionnaire?.buyerSpecialistNeeded === true
        && !data.questionnaire.purchaseTimeline?.trim()
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Please choose a buying timeline.",
          path: ["questionnaire", "purchaseTimeline"],
        });
      }
    }),
});

export const RENTER_REFERRAL_REQUIRED_MESSAGE
  = "Renter sign-up requires a referral link from your agent. Please open the sign-up link your agent sent you.";

/**
 * Generic Renter Registration Schema (Referral required)
 */
export const renterRegisterSchema = z.object({
  body: z
    .object({
      email: z.email(MESSAGES.VALIDATION.INVALID_EMAIL),
      password: z
        .string()
        .min(8, MESSAGES.VALIDATION.PASSWORD_TOO_SHORT)
        .optional(),
      fullName: registrationFullName,
      phoneNumber: registrationPhone,
      // Renter registration is referral-only (agent or admin link). A missing
      // code gets an explicit message instead of the raw type error.
      referralCode: z
        .string({ error: RENTER_REFERRAL_REQUIRED_MESSAGE })
        .trim()
        .min(1, RENTER_REFERRAL_REQUIRED_MESSAGE),
      questionnaire: z
        .object({
          lookingToPurchase: z.boolean().optional(),
          purchaseTimeline: z.string().optional(),
          buyerSpecialistNeeded: z.boolean().optional(),
          renterSpecialistNeeded: z.boolean().optional(),
        })
        .optional(),
    })
    .superRefine((data, ctx) => {
      const validation = ReferralParser.validate(data.referralCode);

      logger.warn(validation, "Validation debugging.");
      if (!validation.isValid) {
        ctx.addIssue({
          code: "custom",
          message: validation.error || "Invalid referral code format",
          path: ["referralCode"],
        });
        return;
      }

      if (validation.type === "agent_referral") {
        if (!data.password) {
          ctx.addIssue({
            code: "custom",
            message: "Password is required for agent referral registration",
            path: ["password"],
          });
        }
      }
      else if (validation.type === "admin_referral") {
        if (data.password) {
          ctx.addIssue({
            code: "custom",
            message:
              "Password should not be provided for admin referral registration",
            path: ["password"],
          });
        }
      }

      if (
        data.questionnaire?.buyerSpecialistNeeded === true
        && !data.questionnaire.purchaseTimeline?.trim()
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Please choose a buying timeline.",
          path: ["questionnaire", "purchaseTimeline"],
        });
      }
    }),
});

// ============================================
// EMAIL VERIFICATION SCHEMAS
// ============================================

/**
 * Verify Email Schema
 */
export const verifyEmailSchema = z.object({
  body: z.object({
    email: z.string().email(MESSAGES.VALIDATION.INVALID_EMAIL),
    code: z.string().length(4, "Verification code must be 4 digits"),
  }),
});

/**
 * Resend Verification Code Schema
 */
export const resendVerificationCodeSchema = z.object({
  body: z.object({
    email: z.string().email(MESSAGES.VALIDATION.INVALID_EMAIL),
  }),
});

// ============================================
// PASSWORD SCHEMAS
// ============================================

/**
 * Request Password Reset Schema
 */
export const requestPasswordResetSchema = z.object({
  body: z.object({
    email: z.string().email(MESSAGES.VALIDATION.INVALID_EMAIL),
  }),
});

/**
 * Verify OTP Schema (for password reset)
 */
export const verifyOTPSchema = z.object({
  body: z.object({
    email: z.string().email(MESSAGES.VALIDATION.INVALID_EMAIL),
    otp: z.string().length(4, "OTP must be 4 digits"),
  }),
});

/**
 * Reset Password Schema
 */
export const resetPasswordSchema = z.object({
  body: z.object({
    email: z.string().email(MESSAGES.VALIDATION.INVALID_EMAIL),
    otp: z.string().length(4, "OTP must be 4 digits"),
    newPassword: z.string().min(8, MESSAGES.VALIDATION.PASSWORD_TOO_SHORT),
  }),
});

/**
 * Update Renter Profile Schema
 */
export const updateRenterProfileSchema = z.object({
  body: z
    .object({
      fullName: z.string().optional(),
      phoneNumber: z.string().optional(),
      emailSubscriptionEnabled: z.boolean().optional(),
      questionnaire: z
        .object({
          buyerSpecialistNeeded: z.boolean().optional(),
          purchaseTimeline: z.string().max(100).optional(),
        })
        .optional(),
    })
    .superRefine((data, ctx) => {
      if (
        data.questionnaire?.buyerSpecialistNeeded === true
        && !data.questionnaire.purchaseTimeline?.trim()
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Please choose a buying timeline.",
          path: ["questionnaire", "purchaseTimeline"],
        });
      }
    }),
});

/**
 * Get Renter Profile Schema
 */
export const getRenterProfileSchema = z.object({
  params: z.object({
    userId: z.string().min(1),
  }),
});

/**
 * Schema for GET /admin/renters
 * Validates pagination and filtering parameters
 */
export const renterListSchema = z.object({
  query: z.object({
    page: z
      .string()
      .optional()
      .transform(val => (val ? Number.parseInt(val, 10) : 1))
      .refine(val => val >= 1, "Page must be >= 1"),

    limit: z
      .string()
      .optional()
      .transform(val => (val ? Number.parseInt(val, 10) : 10))
      .refine(
        val => val >= 1 && val <= 100,
        "Limit must be between 1 and 100",
      ),

    accountStatus: z
      .enum(["pending", "active", "suspended", "deactivated"])
      .optional(),

    sort: z.string().optional().default("-createdAt"),

    search: z.string().optional(),
  }),
});

/**
 * Schema for GET /admin/renters/:renterId
 * Validates renter ID parameter
 */
export const renterDetailSchema = z.object({
  params: z.object({
    renterId: z
      .string()
      .min(24, "Invalid renter ID format")
      .max(24, "Invalid renter ID format"),
  }),
});
