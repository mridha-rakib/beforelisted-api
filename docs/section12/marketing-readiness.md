# Executed local validation supersedes historical source-only status — 2026-11-28

See acceptance-matrix.md and validation-sequence.md for actual executed results (96 files, 721 passing leaf cases), exact separate validation copies, dependency changes and limitations. Operational procedures are in operational-readiness.md. Old NOT EXECUTED statements below describe earlier tasks only. Broadcast remains disabled and renewal registration absent. Provider MessageID capture is implemented and regression-tested; earlier notes calling it absent are superseded. No live provider, production or deployment acceptance is claimed. The authoritative deferred API checklist remains unavailable.

## Historical notes

# Final checkpoint source update

Supersedes the historical MessageID/archive limitations below: marketing now returns structured outcome plus provider ID; cycle writes atomically retain the ID with majority CAS outcome updates. Any Status=Available request is ineligible regardless of agent archive/activity/deletion flags; no global archive mapping is inferred. See final-development-checkpoint.md for source changes, crash limits, unexecuted cases and Section11 classifications. Broadcast block and startup exclusion remain.

# Marketing integration and renewal readiness — 2026-11-27

SOURCE ONLY; every test is NOT EXECUTED. This document supersedes older marketing notes stating that the one-click source is absent. It does not remove the unconditional sendMarketingEmail guard or register the renewal job.

## Requirements and implementation

Preserved: Active legacy/default marketing status; escaped report values; Admin-only preference control and non-overridable Renter opt-outs; AES-256-GCM random encrypted, audience-bound marketing tokens; idempotent timestamp-preserving mutation; authenticated Basic-auth subscription-change webhook; stream checks; separate emailSubscriptionEnabled/system-mail behavior; exact footer, Template40a and success confirmation text.

Prepared custom-mode one-click endpoint: POST <BASE_URL>/renter/marketing/one-click?token=<opaque encrypted marketing token>. Handles application/x-www-form-urlencoded and multipart/form-data with only List-Unsubscribe=One-Click. No session, cookies or Authorization is required. Invalid/tampered tokens, wrong actions and unsupported bodies cannot update a renter. Repeated valid calls return200 without changing an existing renter-origin opt-out timestamp. GET/HEAD return405 without mutation; POST returns200 without redirect. Missing/deleted renters receive the same success envelope without identity disclosure. Configuration/storage errors return a generic retryable503; that is inbound unsubscribe retry, not permission to resend email.

The endpoint is mounted before access logging, performance middleware, body logging and cookies. Cache-Control:no-store and Referrer-Policy:no-referrer are set. The encrypted URL is a bearer capability: configure reverse proxies/CDNs/WAF/APM to redact query strings for this route, disable request-body logging and never log full email headers. Rate/resource limits at the edge must not require login, CSRF cookies, interactive challenge or redirect. Parser limits bound request input. This source does not provide edge rate limiting or make an RFC compliance certification.

The visible footer retains its fragment-token Client page. That page now requires Confirm unsubscribe before its existing POST; merely loading/rendering the GET page does not change preferences. Success title/body remain the approved text. Header one-click requires no second confirmation. Fragment tokens are cleared from address history before POST. Public manual POST retains its existing limiter; one-click is separate so no authenticated context or redirect is introduced.

marketingUnsubscribeHeaders prepares exactly one HTTPS List-Unsubscribe URI and List-Unsubscribe-Post: List-Unsubscribe=One-Click. It uses the existing authenticated encrypted marketing token, not a raw renter email/ID. MARKETING_UNSUBSCRIBE_ONE_CLICK_URL must be the complete HTTPS endpoint without query/fragment/credentials; POSTMARK_MARKETING_UNSUBSCRIBE_MODE must be custom. The shared transporter already converts header objects into Postmark Headers Name/Value entries; no shared transactional headers/transport were changed. The sender branch carries these headers but is unreachable while the unchanged unconditional guard throws. All future marketing dispatch uses maxRetries1; transactional retry behavior remains untouched.

## Provider modes and approval

Postmark's default managed Broadcast mode adds its own footer and RFC8058 headers, and does not permit overriding those headers. Self-managed Broadcast mode is documented and requires explicit Postmark support approval and the stream's Manage unsubscribes on your own setting. Source code or an environment variable is not proof of approval, stream type, DKIM coverage, or successful provider configuration. Do not use the custom helper with managed mode. No API call was made to inspect or configure a server/stream.

Before any separate activation: obtain approval; select/verify the actual Broadcast stream distinct from transactional; confirm self-managed mode; use a dedicated approved/synthetic test server and require valid DKIM covering both unsubscribe headers (RFC8058 h=); verify exact delivered headers, both body links/footers and no tracked/re-written token links; test endpoint HTTPS POST with no redirects/credentials and both encodings; verify reverse-proxy privacy; verify webhook Basic auth/allowlisting/stream IDs; rehearse token-key rotation without invalidating existing opt-out capability unintentionally. No TTL was invented. Existing encrypted token rotation invalidates older links and still needs an approved rotation policy. Provider account approval and staging/provider tests remain UNVERIFIED.

Webhook auth, encrypted token format, purpose audience, Admin lock and transactional subscriptions were not altered. Postmark suppression/resubscribe events never automatically reactivate local renter opt-outs. Webhook ambiguous email resolution remains an operator blocker. No automatic provider suppression API calls, resends or account updates were introduced.

## Renewal source review

Preserved: authoritative User.createdAt; 10/22/34 months and every12 thereafter; America/New_York calendar dates, month-end clamping, no late historical catch-up; no Available unarchived request; legacy missing marketing state treated Active; persisted referredByAgentId and required display names; unique renterId+cycle processing claim; eligibility recheck near submission. Available requests with agent-scoped archives still conservatively return ambiguous-archive and are not sent; renter-wide archive policy remains unresolved rather than inferred.

Corrected: cycle status now stores definitive failed and sandbox/eligibility suppressed explicitly instead of overloading uncertain/skipped, with existing reasons preserved. Accepted means validated provider submission, not inbox delivery. Final eligibility callback also verifies that the current referredByAgentId still matches the name used to prepare the template. A concurrent opt-out/ownership change after the final check cannot recall a provider request. No resend loop or claim lease reclamation was added.

Prerequisites: unique index lease_renewal_events(renterId,cycle), verified collection/model, state lookup/monitoring index if operations need it (no speculative index migration); durable Mongo acknowledgments/replica-set testing; tested scheduler process concurrency; patched Node with working NewYork Intl data. Event create plus unique index is the atomic claim; without the index concurrency safety is unproven. Existing records use processing/skipped/blocked/accepted/uncertain and remain readable; new failed/suppressed are additive. No retrospective migration or replay is performed. Workers must run only when due on the current NewYork calendar day; schedule declaration remains09:00 America/New_York and startLeaseRenewalJob is never imported/registered at bootstrap.

Operator procedure: query lease_renewal_events by renterId/cycle and state, limiting access to identifiers and categorical reason. Reconcile stale processing, uncertain, failed, suppressed and blocked with provider evidence/message activity and safe logs. Never delete a cycle record to retry. A crash before/after acceptance can leave processing or uncertain; retain it and record operator evidence externally until an approved reconciliation interface/policy exists. Accepted cycles are never automatically replayed. Suppressed/blocked/failed cycles also require review, not an automatic resend. Provider MessageID persistence for marketing cycles is still absent (unlike CRM outbox) and remains an explicit source enhancement/approval item for future audited provider reconciliation; no broad sender return-contract redesign was made here.

## Tests authored, not run

marketing-one-click.test: URL-encoded and multipart forms, no redirects, GET/HEAD safety, missing/invalid/tampered token, repeated calls/idempotent filter, only marketing fields changed, required HTTPS headers, unsafe URL/mode guards. marketing-email.test: custom configuration still cannot bypass unconditional block. renewal-outcome-review.test: accepted/uncertain/failed/suppressed cycle states. lease-renewal-scheduler.test: last-moment registered-agent reassignment suppresses dispatch. Client marketing-unsubscribe DOM test: no call on page load; explicit confirmation posts opaque token and preserves exact confirmation. Existing token tamper/Admin lock/webhook/transactional separation tests preserved. These mocks do not establish database atomicity or deliverability.

## Authoritative sources inspected

- Official supplied Section2.1–2.4 task, attachment91d9d18d-d8c4-419c-9989-00473aef4c99; Section2.5–2.6 attachment55ffd42e-19c5-4926-900d-7b723c7cb24d. No other developer instruction/sprint document was independently supplied in this turn; source mapping is to these confirmed task specifications and preserved acceptance matrix.
- https://postmarkapp.com/support/article/1299-how-to-include-a-list-unsubscribe-header (managed versus approved custom modes, Headers array, POST)
- https://postmarkapp.com/support/article/1208-how-to-add-an-unsubscribe-link (required visible Broadcast link and subscription webhook)
- https://www.rfc-editor.org/rfc/rfc8058.html (HTTPS URI, form POST encodings, opaque identity, no auth/session, no redirect, DKIM header coverage)

## Validation/handoff constraints

No installations, repository scripts, tests, type/lint/build, DB/provider calls, browser automation, remote provisioning, credentials, commits, pushes, merges or deployments occurred. Read-only official documentation lookup is not a Postmark API send. The trusted execution environment prerequisite remains unchanged and was not reassessed. Source12 cleanup and its component tests remain incorporated. Marketing remains blocked and renewal job remains unregistered.
