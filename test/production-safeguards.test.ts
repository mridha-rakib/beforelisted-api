import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { productionConfigurationErrors } from "../src/config/production-safeguards.js";
import { env } from "../src/env.js";
import { parseSecondaryCopyConfiguration } from "../src/services/secondary-copy-outbox.service.js";

const seeders = vi.hoisted(() => ({ admin: vi.fn(), agent: vi.fn(), notice: vi.fn() }));
vi.mock("@/seeders/admin.seeder", () => ({ AdminSeeder: { run: seeders.admin } }));
vi.mock("@/seeders/agent.seeder", () => ({ AgentSeeder: { run: seeders.agent } }));
vi.mock("@/seeders/notice.seeder", () => ({ NoticeSeeder: { run: seeders.notice } }));

const safe = {
  JWT_SECRET: "synthetic-access-signing-value",
  JWT_REFRESH_SECRET: "synthetic-refresh-signing-value",
  POSTMARK_MESSAGE_STREAM: "outbound",
  CLIENT_URL: "https://client.example.invalid",
  CORS_ORIGINS: "https://admin.example.invalid, https://www.client.example.invalid/",
  PUBLIC_API_BASE_URL: "https://api.example.invalid/api/v1",
  ENABLE_SCHEDULED_JOBS: "false",
  ENABLE_OUTBOX_WORKERS: "true",
};

describe("production configuration safeguards", () => {
  it("accepts a distinct, transactional, HTTPS-only configuration", () => {
    expect(productionConfigurationErrors(safe)).toEqual([]);
    expect(productionConfigurationErrors({ ...safe, CLIENT_URL: undefined, CORS_ORIGINS: undefined })).toEqual([]);
  });

  it("rejects identical JWT secrets without echoing them", () => {
    const errors = productionConfigurationErrors({ ...safe, JWT_REFRESH_SECRET: safe.JWT_SECRET });
    expect(errors).toEqual(["JWT_SECRET and JWT_REFRESH_SECRET must be different secrets"]);
    expect(errors.join(" ")).not.toContain(safe.JWT_SECRET);
  });

  it("rejects routing transactional email through the Broadcast stream", () => {
    expect(productionConfigurationErrors({ ...safe, POSTMARK_MESSAGE_STREAM: "broadcast" })).toEqual(["POSTMARK_MESSAGE_STREAM must be the transactional stream, not broadcast"]);
  });

  it.each([
    "http://client.example.invalid",
    "https://client.example.invalid/path",
    "https://user:pass@client.example.invalid",
    "https://client.example.invalid/?preview=1",
    "not a url",
  ])("rejects non-origin CLIENT_URL %s", (value) => {
    expect(productionConfigurationErrors({ ...safe, CLIENT_URL: value })).toEqual(["CLIENT_URL must be an HTTPS origin without path, query or credentials"]);
  });

  it("counts invalid CORS_ORIGINS entries without echoing them", () => {
    const errors = productionConfigurationErrors({ ...safe, CORS_ORIGINS: "https://ok.example.invalid,http://insecure.example.invalid,https://x.example.invalid/admin" });
    expect(errors).toEqual(["CORS_ORIGINS contains 2 entries that are not HTTPS origins"]);
    expect(errors.join(" ")).not.toContain("insecure");
  });
});

describe("production startup enforcement", () => {
  const root = path.resolve(__dirname, "..");
  const start = (overrides: Record<string, string>) => spawnSync(process.execPath, ["--import", "tsx", "-e", "await import('./src/env.ts'); console.log('ENV_OK')"], {
    cwd: root,
    encoding: "utf8",
    timeout: 60000,
    env: { ...process.env, NODE_ENV: "production", CLIENT_URL: safe.CLIENT_URL, CORS_ORIGINS: safe.CORS_ORIGINS, JWT_SECRET: safe.JWT_SECRET, JWT_REFRESH_SECRET: safe.JWT_REFRESH_SECRET, POSTMARK_MESSAGE_STREAM: "outbound", PUBLIC_API_BASE_URL: safe.PUBLIC_API_BASE_URL, ENABLE_SCHEDULED_JOBS: safe.ENABLE_SCHEDULED_JOBS, ENABLE_OUTBOX_WORKERS: safe.ENABLE_OUTBOX_WORKERS, ...overrides },
  });

  it("refuses to load production configuration with identical JWT secrets", () => {
    const result = start({ JWT_REFRESH_SECRET: safe.JWT_SECRET });
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("ENV_OK");
    expect(result.stderr).toContain("JWT_SECRET and JWT_REFRESH_SECRET must be different secrets");
    expect(result.stderr).not.toContain(safe.JWT_SECRET);
  });

  it("loads a safe production configuration", () => {
    const result = start({});
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("ENV_OK");
  });
});

describe("production bootstrap secondary-copy keyring check", () => {
  const originalNodeEnv = env.NODE_ENV;
  afterEach(() => {
    env.NODE_ENV = originalNodeEnv;
    vi.unstubAllEnvs();
  });

  it("fails before any seeder runs when the keyring is missing", async () => {
    vi.stubEnv("SECONDARY_COPY_KEYS", "");
    vi.stubEnv("SECONDARY_COPY_ACTIVE_KEY_VERSION", "");
    expect(() => parseSecondaryCopyConfiguration()).toThrow("Secondary copy outbox configuration is invalid");
    env.NODE_ENV = "production";
    const { bootstrapApplication } = await import("../src/config/bootstrap.js");
    await expect(bootstrapApplication()).rejects.toThrow("Secondary copy outbox configuration is invalid");
    expect(seeders.admin).not.toHaveBeenCalled();
  }, 30000);

  it("parses a valid synthetic keyring", () => {
    const key = Buffer.alloc(32, 7).toString("base64");
    vi.stubEnv("SECONDARY_COPY_KEYS", JSON.stringify({ v1: key }));
    vi.stubEnv("SECONDARY_COPY_ACTIVE_KEY_VERSION", "v1");
    vi.stubEnv("SECONDARY_COPY_IDENTITY_KEY", Buffer.alloc(32, 9).toString("base64"));
    vi.stubEnv("SECONDARY_COPY_RETENTION_HOURS", "24");
    expect(parseSecondaryCopyConfiguration()).toMatchObject({ active: "v1", retentionMs: 86400000 });
  });
});
