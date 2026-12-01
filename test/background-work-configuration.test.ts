// Scheduled-job isolation: explicit configuration in every environment,
// outbox workers separated from business schedulers, renewal never started.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveBackgroundWork } from "../src/config/background-work.js";
import { bootstrapApplication } from "../src/config/bootstrap.js";
import { productionConfigurationErrors } from "../src/config/production-safeguards.js";
import { env } from "../src/env.js";

const jobs = vi.hoisted(() => ({
  outbox: vi.fn(),
  expiration: vi.fn(),
  searchConfirmation: vi.fn(),
  upcomingReminder: vi.fn(),
  renewal: vi.fn(),
}));

vi.mock("@/jobs/crm-outbox-recovery.job", () => ({ startCrmOutboxRecoveryJob: jobs.outbox }));
vi.mock("@/jobs/pre-market-expiration.job", () => ({ startPreMarketExpirationJob: jobs.expiration }));
vi.mock("@/jobs/pre-market-search-confirmation.job", () => ({ startPreMarketSearchConfirmationJob: jobs.searchConfirmation }));
vi.mock("@/jobs/pre-market-upcoming-search-expansion-reminder.job", () => ({ startPreMarketUpcomingSearchExpansionReminderJob: jobs.upcomingReminder }));
vi.mock("@/jobs/lease-renewal.job", () => ({ startLeaseRenewalJob: jobs.renewal }));
vi.mock("@/seeders/admin.seeder", () => ({ AdminSeeder: { run: vi.fn() } }));
vi.mock("@/seeders/agent.seeder", () => ({ AgentSeeder: { run: vi.fn() } }));
vi.mock("@/seeders/notice.seeder", () => ({ NoticeSeeder: { run: vi.fn() } }));
vi.mock("@/modules/agent/agent.repository", () => ({
  AgentProfileRepository: class {
    async migrateLegacySharedRequestEmailSubscriptionField() {
      return 0;
    }
  },
}));
vi.mock("@/services/secondary-copy-outbox.service", () => ({ parseSecondaryCopyConfiguration: vi.fn() }));

const original = { NODE_ENV: env.NODE_ENV, ENABLE_SCHEDULED_JOBS: env.ENABLE_SCHEDULED_JOBS, ENABLE_OUTBOX_WORKERS: env.ENABLE_OUTBOX_WORKERS };

function started() {
  return {
    outbox: jobs.outbox.mock.calls.length,
    scheduled: [jobs.expiration, jobs.searchConfirmation, jobs.upcomingReminder].map(job => job.mock.calls.length),
    renewal: jobs.renewal.mock.calls.length,
  };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => Object.assign(env, original));

describe("resolveBackgroundWork", () => {
  it.each([
    ["development default", {}, { scheduledJobs: false, outboxWorkers: false }],
    ["development opt-in keeps earlier behaviour", { ENABLE_SCHEDULED_JOBS: true }, { scheduledJobs: true, outboxWorkers: true }],
    ["staging: outbox only", { ENABLE_SCHEDULED_JOBS: false, ENABLE_OUTBOX_WORKERS: true }, { scheduledJobs: false, outboxWorkers: true }],
    ["staging: everything off", { ENABLE_SCHEDULED_JOBS: false, ENABLE_OUTBOX_WORKERS: false }, { scheduledJobs: false, outboxWorkers: false }],
    ["production: explicitly enabled", { ENABLE_SCHEDULED_JOBS: true, ENABLE_OUTBOX_WORKERS: true }, { scheduledJobs: true, outboxWorkers: true }],
    ["jobs without outbox workers", { ENABLE_SCHEDULED_JOBS: true, ENABLE_OUTBOX_WORKERS: false }, { scheduledJobs: true, outboxWorkers: false }],
  ])("%s", (_label, config, expected) => {
    expect(resolveBackgroundWork(config)).toEqual(expected);
  });
});

describe("bootstrap background work", () => {
  it.each([
    ["production with explicit opt-in", "production", true, true, { outbox: 1, scheduled: [1, 1, 1], renewal: 0 }],
    ["production with ENABLE_SCHEDULED_JOBS=false", "production", false, true, { outbox: 1, scheduled: [0, 0, 0], renewal: 0 }],
    ["staging with all background work off", "production", false, false, { outbox: 0, scheduled: [0, 0, 0], renewal: 0 }],
    ["development default", "development", undefined, undefined, { outbox: 0, scheduled: [0, 0, 0], renewal: 0 }],
    ["development opt-in", "development", true, undefined, { outbox: 1, scheduled: [1, 1, 1], renewal: 0 }],
  ] as const)("%s", async (_label, nodeEnv, scheduled, outbox, expected) => {
    Object.assign(env, { NODE_ENV: nodeEnv, ENABLE_SCHEDULED_JOBS: scheduled, ENABLE_OUTBOX_WORKERS: outbox });
    await bootstrapApplication();
    expect(started()).toEqual(expected);
  });

  it("never imports or registers the lease renewal scheduler", () => {
    const source = readFileSync(path.resolve(__dirname, "../src/config/bootstrap.ts"), "utf8");
    expect(source).not.toMatch(/lease-renewal|startLeaseRenewalJob/);
  });
});

describe("production configuration for background work and links", () => {
  const productionSite = {
    JWT_SECRET: "synthetic-a",
    JWT_REFRESH_SECRET: "synthetic-b",
    POSTMARK_MESSAGE_STREAM: "outbound",
    CLIENT_URL: "https://beforelisted.com",
    ENABLE_SCHEDULED_JOBS: "true",
    ENABLE_OUTBOX_WORKERS: "true",
  };

  it("accepts the production site with its existing confirmation-link fallback", () => {
    expect(productionConfigurationErrors(productionSite)).toEqual([]);
    expect(productionConfigurationErrors({ ...productionSite, CLIENT_URL: "https://www.beforelisted.com" })).toEqual([]);
    expect(productionConfigurationErrors({ ...productionSite, CLIENT_URL: undefined })).toEqual([]);
  });

  it.each(["ENABLE_SCHEDULED_JOBS", "ENABLE_OUTBOX_WORKERS"] as const)("requires %s to be explicit in production", (flag) => {
    expect(productionConfigurationErrors({ ...productionSite, [flag]: undefined })).toEqual([`${flag} must be set explicitly to true or false`]);
  });

  it("requires a staging deployment to name its own API for confirmation links", () => {
    const staging = { ...productionSite, CLIENT_URL: "https://staging.beforelisted.com", ENABLE_SCHEDULED_JOBS: "false" };
    expect(productionConfigurationErrors(staging)).toEqual(["PUBLIC_API_BASE_URL is required when CLIENT_URL is not the production site"]);
    expect(productionConfigurationErrors({ ...staging, PUBLIC_API_BASE_URL: "https://api-staging.beforelisted.com/api/v1" })).toEqual([]);
  });

  it.each(["http://api-staging.beforelisted.com/api/v1", "https://user:pass@api.example.invalid/api/v1", "https://api.example.invalid/api/v1?x=1", "not a url"])("rejects unsafe PUBLIC_API_BASE_URL %s", (value) => {
    expect(productionConfigurationErrors({ ...productionSite, PUBLIC_API_BASE_URL: value })).toEqual(["PUBLIC_API_BASE_URL must be an HTTPS URL without query or credentials"]);
  });
});
