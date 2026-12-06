// Production-only configuration safeguards (Phase 10 operational readiness).
//
// These checks fail startup for configurations that the documented release
// procedures already forbid but the schema alone accepts. Messages name the
// variable only and never include configured values.

export interface ProductionConfigurationInput {
  JWT_SECRET?: string;
  JWT_REFRESH_SECRET?: string;
  POSTMARK_MESSAGE_STREAM?: string;
  CLIENT_URL?: string;
  CORS_ORIGINS?: string;
  PUBLIC_API_BASE_URL?: string;
  PUBLIC_SITE_URL?: string;
  ENABLE_SCHEDULED_JOBS?: string;
  ENABLE_OUTBOX_WORKERS?: string;
}

const PRODUCTION_SITE_HOSTS = new Set(["beforelisted.com", "www.beforelisted.com"]);
const DEFAULT_CLIENT_URL = "https://beforelisted.com";

function isHttpsUrlWithoutQuery(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  }
  catch {
    return false;
  }
}

export function isProductionSite(value: string): boolean {
  try {
    return PRODUCTION_SITE_HOSTS.has(new URL(value.trim()).hostname.toLowerCase());
  }
  catch {
    return false;
  }
}

function isHttpsOrigin(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:"
      && !url.username
      && !url.password
      && (url.pathname === "" || url.pathname === "/")
      && !url.search
      && !url.hash;
  }
  catch {
    return false;
  }
}

export function productionConfigurationErrors(config: ProductionConfigurationInput): string[] {
  const errors: string[] = [];

  // Access and refresh tokens carry no type claim; only distinct signing
  // secrets stop a refresh token from verifying as an access token.
  if (config.JWT_SECRET && config.JWT_SECRET === config.JWT_REFRESH_SECRET)
    errors.push("JWT_SECRET and JWT_REFRESH_SECRET must be different secrets");

  // Section 2.4: system/transactional email must never use the Broadcast stream.
  if (config.POSTMARK_MESSAGE_STREAM === "broadcast")
    errors.push("POSTMARK_MESSAGE_STREAM must be the transactional stream, not broadcast");

  // CORS: production origins must be explicit HTTPS origins. Invalid entries
  // would otherwise be dropped silently by the origin policy.
  if (config.CLIENT_URL !== undefined && !isHttpsOrigin(config.CLIENT_URL))
    errors.push("CLIENT_URL must be an HTTPS origin without path, query or credentials");

  const extraOrigins = (config.CORS_ORIGINS ?? "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);
  const invalidOrigins = extraOrigins.filter(origin => !isHttpsOrigin(origin)).length;
  if (invalidOrigins > 0)
    errors.push(`CORS_ORIGINS contains ${invalidOrigins} entr${invalidOrigins === 1 ? "y" : "ies"} that are not HTTPS origins`);

  // Confirmation links fall back to the production API origin when
  // PUBLIC_API_BASE_URL is unset. That fallback is only correct for the
  // production site; any other deployment (for example staging) must name its
  // own API so its emails never route renters to production.
  if (config.PUBLIC_API_BASE_URL) {
    if (!isHttpsUrlWithoutQuery(config.PUBLIC_API_BASE_URL))
      errors.push("PUBLIC_API_BASE_URL must be an HTTPS URL without query or credentials");
  }
  else if (!isProductionSite(config.CLIENT_URL ?? DEFAULT_CLIENT_URL)) {
    errors.push("PUBLIC_API_BASE_URL is required when CLIENT_URL is not the production site");
  }

  // Site links: a set PUBLIC_SITE_URL must be a plain HTTPS origin, and the
  // production site may only point its links at the production site.
  if (config.PUBLIC_SITE_URL) {
    if (!isHttpsOrigin(config.PUBLIC_SITE_URL))
      errors.push("PUBLIC_SITE_URL must be an HTTPS origin without path, query or credentials");
    else if (isProductionSite(config.CLIENT_URL ?? DEFAULT_CLIENT_URL) && !isProductionSite(config.PUBLIC_SITE_URL))
      errors.push("PUBLIC_SITE_URL must be the production site when CLIENT_URL is the production site");
  }

  // Background work must be an explicit decision in production, so a staging
  // or production rollout can neither start nor silently stop jobs.
  for (const flag of ["ENABLE_SCHEDULED_JOBS", "ENABLE_OUTBOX_WORKERS"] as const) {
    if (config[flag] !== "true" && config[flag] !== "false")
      errors.push(`${flag} must be set explicitly to true or false`);
  }

  return errors;
}
