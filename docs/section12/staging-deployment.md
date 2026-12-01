# Staging deployment procedure — prepared, not executed (2026-11-29)

Scope: `staging.beforelisted.com` (Client), `api-staging.beforelisted.com` (API), `admin-staging.beforelisted.com` (Admin). Nothing here has been provisioned or deployed. No DNS target, hosting provider, credential or infrastructure detail is assumed; every value marked **owner-supplied** must come from the infrastructure owner through the approved secret store, never through chat, email or source control.

## Isolation rules (the agreed architecture)

Staging is a separate copy of the production topology. It shares nothing with production.

- Its own MongoDB replica set and database, loaded with **synthetic data only**. No production restore, and no sanitized production copy unless that is separately approved.
- Its own storage bucket and access key, Postmark server/token, JWT secrets and secondary-copy keyring.
- `NODE_ENV=production`, so the startup safeguards and job rules match production.
- Access restricted at the edge (for example, an IP allowlist or basic auth on all three hosts). The owner chooses the mechanism; none is implemented in source.
- Marketing delivery stays hard-disabled and the renewal scheduler stays unregistered. Neither is controlled by configuration.

Background work is chosen only by explicit flags (corrected 2026-11-29; `NODE_ENV` no longer starts anything):
- `ENABLE_OUTBOX_WORKERS` controls the CRM outbox (every minute) and secondary-copy recovery (every 10 s). These deliver only records this deployment queued in its own database.
- `ENABLE_SCHEDULED_JOBS` controls the business sweeps: pre-market expiration, search confirmation (every 5 min, Template 26 and the system archive) and the Upcoming expansion reminder.

With `NODE_ENV=production`, both flags must be set explicitly to `true` or `false`, or startup is refused. For staging, use `ENABLE_SCHEDULED_JOBS=false` and `ENABLE_OUTBOX_WORKERS=true`, so Section 5 queues can be exercised while no sweep emails renters. Keep `POSTMARK_SANDBOX_MODE=true`, which suppresses every Postmark call, until a provider-test window is authorized. Even then, use only synthetic recipients. Enable `ENABLE_SCHEDULED_JOBS` on staging only for a deliberate sweep test against synthetic data.

Every job uses only the process's own `MONGO_URI` and Postmark token. Keeping those staging-only is what stops staging work from touching production resources.

## API environment inventory (`api-staging.beforelisted.com`)

| Variable | Staging setting | Secret | Notes |
|---|---|---|---|
| `NODE_ENV` | `production` | no | Enables the startup safeguards and workers |
| `PORT` | `7070` | no | Matches the Dockerfile `EXPOSE 7070`; the schema default is 3000 |
| `BASE_URL` | `/api/v1` | no | Default |
| `MONGO_URI` | Staging replica-set URI, with `replicaSet=` and majority write concern available | yes | Owner-supplied. A standalone server breaks the transaction paths |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Two distinct, staging-only random values | yes | Startup refuses identical values. Never reuse production values |
| `JWT_EXPIRY`, `JWT_REFRESH_EXPIRY` | Same policy as production | no | Owner-supplied; no defaults in the schema |
| `SALT_ROUNDS` | Default `12` | no | |
| `POSTMARK_API_TOKEN` | Dedicated staging/test server token | yes | Owner-supplied. Never the production server |
| `POSTMARK_MESSAGE_STREAM` | The transactional stream ID | no | Startup refuses `broadcast` |
| `POSTMARK_SANDBOX_MODE` | `true` | no | Suppresses all Postmark calls, including the startup connection check. In production mode it is honoured only when `CLIENT_URL` is not the production site (corrected 2026-11-29; earlier builds ignored it whenever `NODE_ENV=production`). Set `false` only inside an authorized provider-test window |
| `MOVING_DISCOUNT_CODES_EMAIL_ENABLED` | `false` | no | |
| `EMAIL_FROM_NAME`, `EMAIL_FROM_ADDRESS`, `EMAIL_REPLY_TO` | Approved, verified staging sender | no | Owner-supplied sender |
| `EMAIL_LOGO_URL`, `EMAIL_BRAND_COLOR` | Defaults | no | |
| `EMAIL_MAX_RETRIES`, `EMAIL_RETRY_DELAY_MS` | Same as production | no | Required integers; owner-supplied |
| `HETZNER_BUCKET_NAME`, `HETZNER_S3_ENDPOINT`, `HETZNER_REGION` | Staging bucket | no | Owner-supplied |
| `HETZNER_ACCESS_KEY`, `HETZNER_SECRET_KEY` | Key scoped to the staging bucket only | yes | Owner-supplied |
| `MAX_IMAGE_SIZE`, `ALLOWED_IMAGE_TYPES`, `MAX_EXCEL_SIZE`, `MAX_PDF_SIZE` | Same as production | no | Category icons are separately limited to PNG/JPEG/WebP, 1 MB |
| `ADMIN_EMAIL` | Synthetic staging mailbox | no | |
| `TRUST_PROXY_HOPS` | Number of reverse proxies in front of the API (0–2) | no | Wrong values break the rate limits and client IPs |
| `CLIENT_URL` | `https://staging.beforelisted.com` | no | Must be an HTTPS origin (enforced) |
| `CORS_ORIGINS` | `https://admin-staging.beforelisted.com` | no | Comma-separated HTTPS origins (enforced) |
| `PUBLIC_API_BASE_URL` | `https://api-staging.beforelisted.com/api/v1` | no | **Required on staging.** Without it, Template 26 confirmation links fall back to the production API (`https://api.beforelisted.com/api/v1`). Production startup now refuses a missing value whenever `CLIENT_URL` is not `beforelisted.com`/`www.beforelisted.com`, and refuses non-HTTPS values |
| `ENABLE_OUTBOX_WORKERS` | `true` | no | Required explicitly in production mode |
| `ENABLE_SCHEDULED_JOBS` | `false` | no | Required explicitly in production mode |
| `ADMIN_BOOTSTRAP_PASSWORD` | One-time value, at least 16 non-whitespace characters, first boot only | yes | Used only when no system administrator exists. Never logged. Remove it after first sign-in |
| `LOG_LEVEL` | `info` | no | |
| `SECONDARY_COPY_KEYS` | JSON object `{"<version>": "<base64 of 32 random bytes>"}` | yes | Startup refuses a missing or invalid keyring |
| `SECONDARY_COPY_ACTIVE_KEY_VERSION` | A key in the JSON above (`[A-Za-z0-9_-]+`) | no | |
| `SECONDARY_COPY_IDENTITY_KEY` | Base64 of 32 random bytes; stable for the lifetime of the data | yes | Rotating it needs a migration design |
| `SECONDARY_COPY_RETENTION_HOURS` | Agreed retention, 1–8760 | no | Owner/business decision; no value is assumed |
| Marketing variables (`POSTMARK_MARKETING_*`, `MARKETING_UNSUBSCRIBE_*`) | Leave unset | yes | Delivery is hard-disabled in source regardless |
| `PERF_SLOW_QUERY_MS` | Optional | no | |

Generate the 32-byte keys with a CSPRNG inside the secret manager (for example `openssl rand -base64 32`). Never put them in a ticket or log.

## Client and Admin environment

Both frontends read `NEXT_PUBLIC_*` values **at build time**, so each environment needs its own image build.

| App | Variable | Staging setting |
|---|---|---|
| Client | `NEXT_PUBLIC_API_BASE_URL` | `https://api-staging.beforelisted.com/api/v1` |
| Client | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | A staging key restricted by HTTP referrer to `staging.beforelisted.com`; owner-supplied |
| Client | `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (Dockerfile build arg) | A test-mode key if the build needs one; owner-supplied |
| Admin | `NEXT_PUBLIC_API_BASE_URL` | `https://api-staging.beforelisted.com/api/v1` |

The Client listens on port 3030 and the Admin on port 4000 (per their Dockerfiles).

## Known staging behaviours (baseline, not Phase 10 changes)

- **Email links point at production.** `EMAIL_SITE_URL` is fixed to `https://beforelisted.com` by design. Site links in staging emails (dashboard, edit request, unsubscribe page) open production. The confirmation link uses `PUBLIC_API_BASE_URL` and stays on staging. Check site links in staging email by URL inspection, not by logging in to production.
- **`/report/latest` accepts only production report links.** The route redirects only to `https://beforelisted.com/Market-Reports/<file>.pdf`. A staging report stored under another host returns 503. To test the redirect on staging, register a sample report whose stored link uses that production URL form and points at a non-sensitive sample PDF.
- **Agent referral links point at production.** The agent referral and sign-in links (`/agent` referral endpoint) are fixed to `https://beforelisted.com/signup/renter?ref=…` and `/signin?ref=…`. This is approved behaviour and is preserved. On staging, testers must not use these links to register on the live site.
- **Cookies.** Refresh cookies are `Secure` and `SameSite=None`, so all three hosts must be HTTPS.

## First-time staging administrator setup

The source no longer contains an administrator password. The admin and agent seeders never log credentials.

1. Generate a one-time password of at least 16 characters in the secret manager. Set it as `ADMIN_BOOTSTRAP_PASSWORD` for the first API boot only.
2. Boot the API. On an empty database, the seeder creates the system administrator (the email and name from `SYSTEM_DEFAULT_ADMIN`) and logs only "Administrator created from ADMIN_BOOTSTRAP_PASSWORD…", with the user ID and referral code.
   - If the variable is missing, no administrator is created and a warning is logged.
   - If it is shorter than 16 non-whitespace characters, startup fails without echoing the value.
3. Sign in to `admin-staging`, then change the password at once with the authenticated API route `PUT /api/v1/auth/change-password` (body `currentPassword` and `newPassword`), using that session's access token. The Admin UI has no change-password page. Its forgot/reset flow emails an OTP, which sandbox mode suppresses.
4. Remove `ADMIN_BOOTSTRAP_PASSWORD` from the environment and redeploy. If it is left set, it is ignored and a warning is logged on each boot.
5. Existing administrators are never modified, and their passwords are never read or replaced, so production is unaffected.

The default agent (default referral agent) is created with an unusable random password. If it ever needs to sign in, use the password-reset flow to its mailbox.

## MongoDB replica set and indexes

1. Provision a replica set (three members recommended, so failover can be rehearsed) with majority write concern. Phase 10 transactions and compare-and-swap writes depend on it:
   - Section 5 outboxes;
   - Section 10 share events;
   - owner-match predicates;
   - renewal cycle claims.

   A standalone server fails these paths.
2. Load synthetic data only. Mongoose `autoIndex` builds the declared indexes when the API first connects. Unique indexes that must build cleanly:
   - user `email`;
   - agent profile `userId` and `licenseNumber`;
   - renter `userId`;
   - pre-market `requestId`;
   - blocked-email and moving-discount unique fields;
   - grant-access `(preMarketRequestId, agentId)`;
   - `all_market_shares.eventId`;
   - `lease_renewal_events(renterId, cycle)`;
   - the CRM and secondary-copy outbox identity keys.

   Outbox `{state, createdAt}` indexes support recovery.
3. After first boot, list the indexes (`db.<collection>.getIndexes()`) and compare them with the model declarations. Keep the output as evidence. On a synthetic database, a duplicate means the fixture is wrong; fix the fixture, never the index.
4. `scripts/backfill-grant-scope-at-match.ts` is dry-run by default. Run it on staging, review the output, and use `--apply` only on staging.

## DNS and TLS requirements

| Host | Points to | Certificate |
|---|---|---|
| `staging.beforelisted.com` | Client service ingress, owner-supplied | Valid public TLS |
| `api-staging.beforelisted.com` | API service ingress, owner-supplied | Valid public TLS |
| `admin-staging.beforelisted.com` | Admin service ingress, owner-supplied | Valid public TLS |

No record type or target is assumed. Do not reuse production load balancers. Before creating the records, the DNS owner confirms that the `beforelisted.com` zone change is authorized and that no existing `*-staging` record is in use.

## Health checks

The API has no dedicated health route. Until one is added through a separate reviewed change, use unauthenticated reads that exercise the database:

- **Liveness/readiness:** `GET https://api-staging.beforelisted.com/api/v1/notice` returns 200. `GET /api/v1/faq` returns 200.
- **Startup:** the logs show "Bootstrapping application...", the seeders finishing and "Some background work is disabled for this process" with `scheduledJobs: false, outboxWorkers: true`. There must be no "Pre-market search confirmation job scheduled" line. A refused start prints `Unsafe production configuration: ...` or `Secondary copy outbox configuration is invalid` and exits 1.
- **CORS preflight:** `OPTIONS` from `https://admin-staging.beforelisted.com` and `https://staging.beforelisted.com` succeeds with `Access-Control-Allow-Credentials: true`. A request from any other origin is refused.
- **Client:** `GET /` returns 200, and `GET /report/latest` returns 302 (or 404 when no report exists). **Admin:** `GET /signin` returns 200.
- **Workers:** with sandbox mode on, the secondary-copy and CRM recovery logs show no repeated "recovery failed" errors.

## Deployment order

1. The infrastructure owner provisions the replica set, bucket, Postmark test server, DNS/TLS and edge access control, and loads the secret store. This needs explicit authorization.
2. Deploy the API image built from the release-candidate source. Confirm the startup health checks pass and the indexes were built.
3. Build and deploy the Admin image, then the Client image, with the staging `NEXT_PUBLIC_API_BASE_URL`.
4. Run the smoke checks above, then the client-acceptance walkthrough with synthetic accounts.
5. Only after written authorization, open a provider-test window (`POSTMARK_SANDBOX_MODE=false`, synthetic recipients only) for `provider-acceptance.md`.

## Rollback (staging)

- **Application:** redeploy the previous image tag for the affected service. The schema changes are additive, so earlier builds can read the data.
- **Configuration:** fix the unsafe value. Never weaken a startup safeguard to restore service.
- **Data:** staging data is synthetic, so the database can be dropped and reseeded. Keep outbox, share-event and renewal records while any test reconciliation is still open.
- **Provider window:** set `POSTMARK_SANDBOX_MODE=true` and redeploy to stop all outbound mail immediately.
