// End-to-end proof, in an isolated child process running NODE_ENV=production,
// that a staging deployment with POSTMARK_SANDBOX_MODE=true opens no network
// connection to Postmark: not for the startup connection check, a normal send,
// or a CRM single-attempt send. Every non-loopback socket connect is recorded
// and blocked, so even the production-site control case cannot reach Postmark.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

const childScript = `
const net = await import("node:net");
const attempts = [];
const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = args[0];
  const host = first && typeof first === "object" && !Array.isArray(first)
    ? (first.path ? "unix" : (first.host || "localhost"))
    : (typeof args[1] === "string" ? args[1] : "localhost");
  if (!["127.0.0.1", "::1", "localhost", "unix"].includes(host)) {
    attempts.push(host);
    throw new Error("blocked by isolation test");
  }
  return originalConnect.apply(this, args);
};
const { PostmarkEmailTransporter } = await import("./src/services/email.transporter.ts");
let verifyCalls = 0;
const originalVerify = PostmarkEmailTransporter.prototype.verify;
PostmarkEmailTransporter.prototype.verify = function () { verifyCalls++; return originalVerify.call(this); };
await import("./src/services/email.service.ts");
const { emailConfig } = await import("./src/config/email.config.ts");
await new Promise(resolve => setTimeout(resolve, 300));
const transporter = new PostmarkEmailTransporter({ ...emailConfig, maxRetries: 1, retryDelayMs: 1 });
const normal = await transporter.send({ to: "renter@example.invalid", subject: "Isolation", html: "<p>x</p>", text: "x" });
const crm = await transporter.send({ to: "crm@example.invalid", subject: "Isolation", html: "<p>x</p>", text: "x", deliveryPolicy: "crm-single-attempt" });
console.log("RESULT=" + JSON.stringify({ sandbox: emailConfig.postmark.sandboxMode, verifyCalls, attempts, normalId: normal.messageId, crmOutcome: crm.deliveryOutcome }));
process.exit(0);
`;

function run(overrides: Record<string, string>) {
  const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", childScript], {
    cwd: root,
    encoding: "utf8",
    timeout: 90000,
    env: {
      ...process.env,
      NODE_OPTIONS: "",
      NODE_ENV: "production",
      JWT_SECRET: "synthetic-access-signing-value",
      JWT_REFRESH_SECRET: "synthetic-refresh-signing-value",
      POSTMARK_API_TOKEN: "synthetic-no-provider-access",
      POSTMARK_MESSAGE_STREAM: "outbound",
      POSTMARK_SANDBOX_MODE: "true",
      ENABLE_SCHEDULED_JOBS: "false",
      ENABLE_OUTBOX_WORKERS: "true",
      CORS_ORIGINS: "",
      EMAIL_MAX_RETRIES: "1",
      EMAIL_RETRY_DELAY_MS: "1",
      ...overrides,
    },
  });
  const line = result.stdout.split("\n").find(entry => entry.startsWith("RESULT="));
  if (!line)
    throw new Error(`child produced no result (status ${result.status}): ${result.stderr.slice(0, 500)}`);
  return JSON.parse(line.slice("RESULT=".length)) as { sandbox: boolean; verifyCalls: number; attempts: string[]; normalId: string; crmOutcome: string };
}

describe("staging email isolation (NODE_ENV=production, synthetic token, network blocked)", () => {
  it("makes no Postmark connection at startup or on send when staging runs in sandbox mode", () => {
    const outcome = run({ CLIENT_URL: "https://staging.beforelisted.com", PUBLIC_API_BASE_URL: "https://api-staging.beforelisted.com/api/v1" });
    expect(outcome.sandbox).toBe(true);
    expect(outcome.verifyCalls).toBe(0);
    expect(outcome.attempts).toEqual([]);
    expect(outcome.normalId).toMatch(/^sandbox-/);
    expect(outcome.crmOutcome).toBe("suppressed");
  }, 120000);

  it("control: the production site still attempts Postmark delivery, which the guard blocks", () => {
    const outcome = run({ CLIENT_URL: "https://beforelisted.com", PUBLIC_API_BASE_URL: "https://api.beforelisted.com/api/v1" });
    expect(outcome.sandbox).toBe(false);
    expect(outcome.verifyCalls).toBeGreaterThan(0);
    expect(outcome.attempts.length).toBeGreaterThan(0);
    expect(new Set(outcome.attempts)).toEqual(new Set(["api.postmarkapp.com"]));
    expect(outcome.normalId).toBe("");
  }, 120000);
});
