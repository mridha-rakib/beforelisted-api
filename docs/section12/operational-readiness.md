# Operational activation procedures — prepared, not executed

Local validation uses Node 24.20.0, npm 11.19.0, Admin pnpm 9.12.2 and Client pnpm 9.15.0. No live credential, provider or production operation is authorized by this document. The original development snapshots are unchanged. Use the separate local validation copies documented in validation-sequence.md.

## Marketing activation configuration

Broadcast remains blocked by `requireSupportedUnsubscribeIntegration()` regardless of environment flags. Do not remove that guard merely because local tests pass. A future reviewed activation change requires:

1. Written Postmark approval for the intended custom unsubscribe mode, a verified Broadcast stream distinct from the transactional stream, and an approved sending domain/DKIM configuration.
2. Secret-store configuration for `POSTMARK_MARKETING_STREAM`, `POSTMARK_MARKETING_UNSUBSCRIBE_MODE=custom`, distinct `MARKETING_UNSUBSCRIBE_SECRET`, `POSTMARK_MARKETING_WEBHOOK_USERNAME`, `POSTMARK_MARKETING_WEBHOOK_PASSWORD`, HTTPS `MARKETING_UNSUBSCRIBE_PAGE_URL`, and HTTPS `MARKETING_UNSUBSCRIBE_ONE_CLICK_URL`. Use the deployed route, not a guessed path; the one-click router is mounted before request logging. Never store values in this document or source control.
3. Verify the subscription-change webhook route/auth, authenticated encrypted token, one-click POST content types, no redirect/auth requirement, idempotent opt-out, GET/HEAD safety, visible unsubscribe footer/address, and DKIM coverage of List-Unsubscribe and List-Unsubscribe-Post in actual received synthetic mail. Confirm actual Postmark header/footer behavior in the approved account. These external checks are NOT EXECUTED.
4. Prove renter/Postmark opt-outs cannot be reactivated by Admin, ambiguous/duplicate email identities fail visibly, and transactional subscriptions are unchanged. Local mocked regressions exercise these source rules; they do not verify provider configuration.
5. Agree monitoring, suppression reconciliation, retention and a separately authorized activation window. Never infer delivery from sandbox success, accepted submission, or missing MessageID.

## Renewal scheduler registration procedure

`startLeaseRenewalJob()` remains unregistered: no bootstrap import/call has been added. Its declaration is 09:00 America/New_York. After marketing approval, dependency remediation and release sign-off, prepare a separate reviewed startup change to register it in the designated worker only. Do not implicitly register it in web processes or enable it through a synthetic test environment.

Require a MongoDB replica set, verified majority write support and unique `lease_renewal_events(renterId,cycle)` index before workers start. Verify CRM deterministic event identity, secondary deterministic identity/state indexes, `all_market_shares(eventId)` uniqueness and all declared model indexes. Local tests initialize synthetic indexes; they do not deploy production indexes. Inspect real index-creation plans under separate authorization, including duplicate cleanup decisions; do not silently delete records to make an index succeed.

Confirm authoritative User.createdAt, New York due dates at 10/22/34 months and every 12 thereafter, exact due-day-only processing, opt-out/Available-request exclusions, agent identity/name resolution and last-moment eligibility checks. Do not backfill missed cycles or interpret scoped archives as a renter-wide exception without authoritative evidence. `processing` is a durable claim; a duplicate worker must not resend it. Monitor stale processing, uncertain, failed, blocked and suppressed cycles. Acceptance and a validated provider ID are persisted together using a processing-state CAS with majority concern. If provider acceptance or persistence is uncertain, preserve the claim, restrict operator access, correlate provider records and record reconciliation evidence; never clear the claim, delete a cycle, reclaim a lease, or automatically resend it.

## CRM and secondary-copy workers

Provision a reviewed synthetic-to-release key-management plan and indexes described in `../secondary-copy-outbox-integration.md` and `../section5-crm-outbox-assessment.md`. Encryption keys belong only in the secret store. All nodes need the same keyring; preserve old encryption versions until retained payloads can be read. The secondary identity key must remain stable; rotating it requires an explicit migration design.

Review waiting-verification/waiting-primary/ready/pending and terminal delivery records through a restricted operator procedure. Pending/interrupted and uncertain outcomes are not proof of nonacceptance. Sandbox suppression is not delivery. Preserve real provider IDs and sanitized diagnostics. Primary transactional retries remain an explicit limitation: an uncertain primary acceptance can produce duplicate primaries while one stored secondary intent remains single-attempt. Business-operation reinvocation can create a new primary dispatch/secondary intent. Do not promise business-event exactly-once delivery or change this accepted contract during rollout.

## JWT rotation procedure

The current implementation signs/verifies HS256 access and refresh tokens with separate configured secrets. It does not implement a dual-key grace window or per-token revocation registry. Five synthetic unit cases rehearse key separation, access rotation, refresh rotation, algorithm rejection and expiry; no live keys are changed.

1. Agree the owner, maintenance window and forced sign-in impact. Inventory every API node, cookie domain, frontend session storage and refresh consumer. Keep keys out of logs/reports.
2. Generate distinct new access/refresh secrets in the approved secret manager. Deploy them consistently to all issuing/verifying nodes; a mixed key rollout rejects sessions unpredictably. Rotating both keys invalidates existing access and refresh tokens; test sign-in/refresh and role checks with synthetic accounts before authorized rollout.
3. Verify old tokens reject and new tokens work, client expiry/refresh error handling clears local session state, and existing rate limits/CORS/proxy settings behave correctly. Do not claim an isolated signature test proves distributed rollout correctness.
4. Rollback application code while retaining the newly rotated keys where possible. Never restore a potentially exposed key merely to revive sessions; if key rollback is unavoidable, use another fresh key pair and another coordinated sign-in window. Provider keys and outbox encryption keys have separate rotation procedures.

## Startup configuration safeguards (implemented 2026-11-28)

`NODE_ENV=production` now refuses to start, with a value-free message, when any of the following holds (`src/config/production-safeguards.ts`, called from `src/env.ts`; covered by `test/production-safeguards.test.ts`, including real child-process startups):

- `JWT_SECRET` equals `JWT_REFRESH_SECRET`. Tokens carry no type claim, so identical secrets would let a refresh token verify as an access token.
- `POSTMARK_MESSAGE_STREAM=broadcast`. Section 2.4 forbids system/transactional mail on the Broadcast stream. (Marketing already refuses a stream equal to the transactional one.)
- `CLIENT_URL` or any `CORS_ORIGINS` entry is not an HTTPS origin with no path, query or credentials. Previously such entries were silently dropped.
- Production bootstrap now validates the secondary-copy keyring (`SECONDARY_COPY_KEYS`, `SECONDARY_COPY_ACTIVE_KEY_VERSION`, `SECONDARY_COPY_IDENTITY_KEY`, `SECONDARY_COPY_RETENTION_HOURS`) **before** seeders run. Before this change, a missing keyring meant the 10-second recovery worker logged generic failures while every Section 5 secondary copy failed closed.

Pre-staging corrections (2026-11-29), covered by `test/background-work-configuration.test.ts` and `test/default-account-bootstrap.test.ts`:

- **Scheduled-job isolation.** `NODE_ENV=production` no longer starts background work. `ENABLE_OUTBOX_WORKERS` (CRM dispatch and secondary-copy recovery) and `ENABLE_SCHEDULED_JOBS` (expiration, search confirmation, Upcoming reminder) are honoured in every environment. In production both must be set explicitly, or startup is refused. Production keeps its current behaviour only with both set to `true`. Staging uses `false`/`true`. The renewal scheduler stays unregistered, and the marketing guard is unchanged.
- **Staging email suppression.** `POSTMARK_SANDBOX_MODE=true` now suppresses email under `NODE_ENV=production` when `CLIENT_URL` is not `beforelisted.com`/`www.beforelisted.com`. The production site still ignores the flag, so production email cannot be silently suppressed (`test/postmark-sandbox-mode.test.ts`).
- **Confirmation-link routing.** Production startup refuses a missing `PUBLIC_API_BASE_URL` when `CLIENT_URL` is not the production site, because the fallback is the production API. It also refuses a non-HTTPS value. Production with `CLIENT_URL=https://beforelisted.com` keeps the existing fallback.
- **Default accounts.** The hard-coded administrator password and its plaintext log line are removed. A missing administrator is created only from a one-time `ADMIN_BOOTSTRAP_PASSWORD` (at least 16 characters). Without it, nothing is created; a weak value fails startup. Existing administrators and their passwords are never touched. The default agent's hard-coded, logged password is replaced by an unusable random one, and an existing agent's password is unchanged. First-time procedure: `staging-deployment.md`.

Pre-deploy check: confirm the target environment satisfies all of these rules before rolling out this build. These checks do not enable marketing delivery or renewal scheduling.

## MongoDB indexes, migrations and transaction prerequisites

- Mongoose `autoIndex` is not disabled, so declared indexes are built when models compile after connection. A unique index build fails if duplicate data exists. Before release, compare declared indexes with the deployed ones on a staging copy of production data. New Phase 10 unique indexes: `all_market_shares.eventId`, `lease_renewal_events(renterId, cycle)`. Outbox state indexes: CRM registration and secondary-copy outboxes `{state, createdAt}` plus their deterministic identity keys. Resolve any duplicates by a reviewed decision; never delete records to make an index succeed.
- Migrations: bootstrap runs the idempotent legacy agent email-subscription field migration on every start. `scripts/backfill-grant-scope-at-match.ts` is dry-run by default; run `--apply` only after reviewing its dry-run output on staging, and keep the output as evidence. No marketing-preference backfill is performed; absent fields read as Active by model default.
- Transactions: Section 5 outboxes, Section 10 share events, owner-match predicates and renewal cycle claims use multi-document transactions or majority CAS. MongoDB must be a replica set (or sharded cluster) with majority write concern available. A standalone server will fail these paths. Local evidence is a single-node synthetic replica set; it does not prove failover behaviour.

## CORS configuration

Set `CLIENT_URL` to the primary renter/agent origin and `CORS_ORIGINS` to a comma-separated list of every other approved origin (Admin dashboard, `www` variant, approved staging previews). Production allows no implicit localhost, preview or tunnel origins. The startup safeguard rejects non-HTTPS or path-bearing entries. Verify actual preflight responses from each deployed frontend origin on staging.

## Provider MessageID reconciliation

A delivery counts as `accepted` only when Postmark returns a non-empty MessageID (`src/services/delivery-outcome.ts`). Sandbox IDs and suppression are recorded as `suppressed`; everything else is `uncertain`. For uncertain outcomes (secondary copies, CRM, share notifications, renewal cycles): keep the record and claim, look the message up in Postmark Activity by recipient, time window and stream, record the matched MessageID or a documented "not sent" finding, and only then decide on a manual resend. Never infer delivery from a missing MessageID or from sandbox success. Operator access to these records must be restricted.

## DocuSign referral verification (Section 9)

Source holds the six PowerForm IDs, the account ID and the field names exactly as instructed, builds links with `URLSearchParams` (`+` for spaces) and fails closed for unlisted scenarios. External acceptance still requires, with authorized test accounts only: for each scenario, a real Postmark-delivered Template 16/29 email whose link opens in Chrome and Safari and pre-fills ReferringAgentName/ClosingAgentName/RenterName correctly, including Scenario 5 ClosingAgentName = renter's registered agent. Do not send to real renters.

## Storage permissions and category icons

Category icons are validated server-side by magic bytes (PNG/JPEG/WebP only, maximum 1 MB) and Admin authorization. The Client renders only http(s) icon URLs, through `next/image` with `unoptimized`, falling back to the default Truck/Wifi/Tag icon on load failure. Prerequisites: the Hetzner bucket credentials (`HETZNER_*`) can write the icon and report prefixes, and objects are publicly readable by URL as intended. If the storage host changes and optimized rendering is wanted later, also review `next.config.ts` `images.remotePatterns`. Verify an upload/replace round trip and the public `/report/latest` redirect on staging; neither has been exercised against real storage.

## Staging configuration

The full procedure, environment inventory, DNS, health checks and rollback are in `staging-deployment.md`. Staging must mirror production topology: a replica-set MongoDB with synthetic data only (any production-derived copy needs separate approval), `NODE_ENV=production` so the startup safeguards and scheduled-job rules match, distinct staging JWT secrets, a staging secondary-copy keyring, Postmark sandbox or a dedicated test server with approved synthetic recipients, staging DocuSign test access, a staging bucket, and explicit staging `CLIENT_URL`/`CORS_ORIGINS`. Keep marketing delivery hard-disabled and the renewal job unregistered on staging as well. Do not point staging at production databases, buckets or Postmark servers.

## Rollback procedures

1. Application: redeploy the previous build artifact. Phase 10 schema additions are additive (new optional fields, new collections and indexes), so the previous build can read the data. Do not drop new collections during rollback; keep outbox, share-event and renewal-cycle records for reconciliation.
2. Dependencies: the lockfiles are self-contained; rolling back the build restores the previous lockfile. Do not hot-patch lockfiles in production.
3. Configuration: the startup safeguards only reject unsafe values. If a rollback re-exposes an unsafe configuration, fix the configuration; never weaken the check to restore service.
4. JWT keys: follow the JWT rollback rule above (never restore a potentially exposed key).
5. Indexes: an index that failed to build can be dropped and rebuilt after data review. Never drop the unique indexes protecting `eventId` or `(renterId, cycle)` while workers run.
6. Scheduler and marketing: no rollback action is needed while they stay disabled. If either is ever activated, deactivating requires the reviewed reverse change plus reconciliation of in-flight cycles.

## External provider and release checklist

Step-by-step provider checks are in `provider-acceptance.md`. The ordered activation and deployment sequence is in `rollout-checklist.md`.

- Obtain the authoritative deferred API defect checklist; do not invent issue IDs or expected outcomes. The only authoritative carry-over text available is the instruction to "complete the cleanup items from last phase that we agreed to carry over" plus the four carry-overs named in the sprint plan (JWT rotation, auth rate limits, CORS origins, R-223908), which are addressed.
- Dependency audits: API (npm and pnpm lockfiles), Admin and Client report zero findings as of 2026-11-28 (see dependency-remediation.md). Re-run audits at release time.
- Review all twelve acceptance sections against local report coverage and client sign-off. R-223908 is synthetically verified as a display contract, not a production-record reproduction or authorization to rewrite persisted scope.
- With separate authorization, verify all six DocuSign PowerForms/fields, actual Template 16/29 envelopes, Postmark welcome/Buyer Interest/plain-text CRM headers, webhook authentication, S3 icon/report persistence, DKIM and deliverability. No real provider verification has been performed here.
- Agree operator alerts, reconciliation access, worker scheduling, retention, key rotation, deployed Mongo version/indexes, CORS origins and rollback procedures before activation. Keep Broadcast and renewal registration disabled until those approvals are complete.
