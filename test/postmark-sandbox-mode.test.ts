// POSTMARK_SANDBOX_MODE must hard-suppress email on staging (NODE_ENV=production,
// non-production CLIENT_URL) while the production site keeps ignoring the flag.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { resolvePostmarkSandboxMode } from "../src/config/email.config.js";

describe("resolvePostmarkSandboxMode", () => {
  it.each([
    ["development always suppresses", "development", false, undefined, true],
    ["test always suppresses", "test", false, undefined, true],
    ["staging honours the sandbox flag", "production", true, "https://staging.beforelisted.com", true],
    ["staging without the flag delivers", "production", false, "https://staging.beforelisted.com", false],
    ["production site ignores the flag", "production", true, "https://beforelisted.com", false],
    ["www production site ignores the flag", "production", true, "https://www.beforelisted.com", false],
    ["default CLIENT_URL is the production site", "production", true, undefined, false],
    ["production site without the flag delivers", "production", false, "https://beforelisted.com", false],
  ])("%s", (_label, nodeEnv, sandboxFlag, clientUrl, expected) => {
    expect(resolvePostmarkSandboxMode({ nodeEnv, sandboxFlag, clientUrl })).toBe(expected);
  });
});

describe("email configuration loaded in production mode", () => {
  const root = path.resolve(__dirname, "..");
  const load = (overrides: Record<string, string>) => spawnSync(process.execPath, ["--import", "tsx", "-e", "const { emailConfig } = await import('./src/config/email.config.ts'); console.log('SANDBOX=' + emailConfig.postmark.sandboxMode)"], {
    cwd: root,
    encoding: "utf8",
    timeout: 60000,
    env: {
      ...process.env,
      NODE_ENV: "production",
      JWT_SECRET: "synthetic-access-signing-value",
      JWT_REFRESH_SECRET: "synthetic-refresh-signing-value",
      POSTMARK_MESSAGE_STREAM: "outbound",
      POSTMARK_SANDBOX_MODE: "true",
      ENABLE_SCHEDULED_JOBS: "false",
      ENABLE_OUTBOX_WORKERS: "true",
      CORS_ORIGINS: "",
      ...overrides,
    },
  });

  it("suppresses email for a staging deployment", () => {
    const result = load({ CLIENT_URL: "https://staging.beforelisted.com", PUBLIC_API_BASE_URL: "https://api-staging.beforelisted.com/api/v1" });
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("SANDBOX=true");
  });

  it("keeps the production site delivering even if the flag is set", () => {
    const result = load({ CLIENT_URL: "https://beforelisted.com", PUBLIC_API_BASE_URL: "https://api.beforelisted.com/api/v1" });
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("SANDBOX=false");
  });
});
