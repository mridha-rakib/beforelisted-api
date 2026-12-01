// file: src/config/email.config.ts

import { z } from "zod";

import type { IEmailConfig, IPostmarkConfig } from "@/services/email.types";

import { isProductionSite } from "@/config/production-safeguards";
import { env } from "@/env";
import { normalizeEmailLogoUrl } from "@/services/email-branding";

// NODE_ENV is validated centrally by `src/env.ts`; reuse it here instead of
// re-parsing `process.env` so the two schemas can't drift apart.
//
// POSTMARK_SANDBOX_MODE is parsed with explicit string handling rather than
// `z.coerce.boolean()` because Zod coerces BOTH "true" and "false" to
// `true` (any non-empty string is truthy). We need "false" to mean `false`.
const emailConfigSchema = z.object({
  POSTMARK_API_TOKEN: z.string().min(1, "POSTMARK_API_TOKEN is required"),
  POSTMARK_MESSAGE_STREAM: z
    .enum(["outbound", "broadcast"])
    .default("outbound"),
  POSTMARK_SANDBOX_MODE: z
    .string()
    .optional()
    .transform((value) => {
      if (value === undefined || value === "")
        return false;
      const normalized = value.trim().toLowerCase();
      if (normalized === "true" || normalized === "1" || normalized === "yes")
        return true;
      if (normalized === "false" || normalized === "0" || normalized === "no")
        return false;
      // Unknown value — default to off so we don't accidentally suppress
      // production emails.
      return false;
    }),
  EMAIL_FROM_NAME: z.string().default("BeforeListed"),
  EMAIL_FROM_ADDRESS: z.email("EMAIL_FROM_ADDRESS must be valid email"),
  EMAIL_REPLY_TO: z.email().optional(),
  EMAIL_LOGO_URL: z
    .string()
    .optional()
    .transform(value => normalizeEmailLogoUrl(value)),
  EMAIL_BRAND_COLOR: z
    .string()
    .regex(/^#[0-9A-F]{6}$/i)
    .optional(),
  EMAIL_MAX_RETRIES: z.coerce.number().int(),
  EMAIL_RETRY_DELAY_MS: z.coerce.number().int(),
  MOVING_DISCOUNT_CODES_EMAIL_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform(value => value === "true"),
});

type EmailConfigInput = z.infer<typeof emailConfigSchema>;

export function createEmailConfig(): IEmailConfig {
  const envVars = emailConfigSchema.parse(process.env);
  const config: IEmailConfig = {
    postmark: createPostmarkConfig(envVars),
    from: {
      name: env.EMAIL_FROM_NAME,
      email: env.EMAIL_FROM_ADDRESS,
    },
    replyTo: env.EMAIL_REPLY_TO,
    logoUrl: envVars.EMAIL_LOGO_URL,
    brandColor: env.EMAIL_BRAND_COLOR,
    adminEmail: env.ADMIN_EMAIL,
    maxRetries: env.EMAIL_MAX_RETRIES,
    retryDelayMs: env.EMAIL_RETRY_DELAY_MS,
    movingDiscountCodesEmailEnabled:
      envVars.MOVING_DISCOUNT_CODES_EMAIL_ENABLED,
  };

  return config;
}

/**
 * Decides whether outbound email is hard-suppressed.
 *
 * - Local development and automated tests never deliver email, regardless of
 *   configuration, so an unsafe local .env value cannot send to real users.
 * - The production site (CLIENT_URL beforelisted.com / www, or the default)
 *   ignores POSTMARK_SANDBOX_MODE, so production email can never be silently
 *   suppressed by a stray flag (unchanged behaviour).
 * - Any other deployment running with NODE_ENV=production (for example
 *   staging) honours POSTMARK_SANDBOX_MODE=true, so it can mirror production
 *   rules without sending email.
 */
export function resolvePostmarkSandboxMode(input: {
  nodeEnv: string;
  sandboxFlag: boolean;
  clientUrl?: string;
}): boolean {
  if (["development", "test", "testing"].includes(input.nodeEnv))
    return true;
  if (!input.sandboxFlag)
    return false;
  if (input.nodeEnv !== "production")
    return true;
  return !isProductionSite(input.clientUrl ?? "https://beforelisted.com");
}

function createPostmarkConfig(envVars: EmailConfigInput): IPostmarkConfig {
  const isProduction = env.NODE_ENV === "production";

  return {
    apiToken: envVars.POSTMARK_API_TOKEN,
    messageStream: envVars.POSTMARK_MESSAGE_STREAM,
    sandboxMode: resolvePostmarkSandboxMode({
      nodeEnv: env.NODE_ENV,
      sandboxFlag: envVars.POSTMARK_SANDBOX_MODE,
      clientUrl: env.CLIENT_URL,
    }),
    serverUrl: "https://api.postmarkapp.com",
    timeout: isProduction ? 15000 : 10000,
  };
}

export const emailConfig = createEmailConfig();
