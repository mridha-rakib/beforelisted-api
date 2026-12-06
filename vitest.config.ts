import path from "node:path";
import { defineConfig } from "vitest/config";

// Never load .env files or preserve inherited service credentials in tests.
// Development mode preserves the existing test fixture behavior; scheduled
// workers and promotional mail remain disabled. External transport must be mocked.
const syntheticEnv = {
  NODE_ENV: "development",
  MONGO_URI: "mongodb://127.0.0.1:29480/phase10_unit_synthetic?replicaSet=section5outbox",
  JWT_SECRET: "synthetic-test-access-signing-only",
  JWT_REFRESH_SECRET: "synthetic-test-refresh-signing-only",
  JWT_EXPIRY: "15m",
  JWT_REFRESH_EXPIRY: "7d",
  SALT_ROUNDS: "4",
  POSTMARK_API_TOKEN: "synthetic-no-provider-access",
  POSTMARK_MESSAGE_STREAM: "outbound",
  POSTMARK_SANDBOX_MODE: "true",
  MOVING_DISCOUNT_CODES_EMAIL_ENABLED: "false",
  EMAIL_FROM_NAME: "Synthetic BeforeListed",
  EMAIL_FROM_ADDRESS: "sender@example.invalid",
  EMAIL_REPLY_TO: "reply@example.invalid",
  EMAIL_LOGO_URL: "cid:beforelisted-email-logo.png",
  EMAIL_BRAND_COLOR: "#1890FF",
  EMAIL_MAX_RETRIES: "1",
  EMAIL_RETRY_DELAY_MS: "1",
  HETZNER_BUCKET_NAME: "synthetic-test-bucket",
  HETZNER_S3_ENDPOINT: "https://storage.example.invalid",
  HETZNER_ACCESS_KEY: "synthetic-no-storage-access",
  HETZNER_SECRET_KEY: "synthetic-no-storage-access",
  HETZNER_REGION: "synthetic",
  MAX_IMAGE_SIZE: "1048576",
  ALLOWED_IMAGE_TYPES: "image/png,image/jpeg,image/webp",
  MAX_EXCEL_SIZE: "1048576",
  MAX_PDF_SIZE: "1048576",
  ADMIN_EMAIL: "admin@example.invalid",
  CLIENT_URL: "https://client.example.invalid",
  CORS_ORIGINS: "https://client.example.invalid",
  PUBLIC_API_BASE_URL: "https://api.example.invalid/api/v1",
  ENABLE_SCHEDULED_JOBS: "false",
  LOG_LEVEL: "silent",
};
Object.assign(process.env, syntheticEnv);

export default defineConfig({
  envDir: false,
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { env: syntheticEnv },
});
