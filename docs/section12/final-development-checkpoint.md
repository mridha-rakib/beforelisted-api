# Executed local validation supersedes historical source-only status — 2026-11-28

See acceptance-matrix.md and validation-sequence.md for actual executed results (96 files, 721 passing leaf cases), exact separate validation copies, dependency changes and limitations. Operational procedures are in operational-readiness.md. Old NOT EXECUTED statements below describe earlier tasks only. Broadcast remains disabled and renewal registration absent. Provider MessageID capture is implemented and regression-tested; earlier notes calling it absent are superseded. No live provider, production or deployment acceptance is claimed. The authoritative deferred API checklist remains unavailable.

## Historical notes

# Requirement recovery/source-freeze update — 2026-11-28

See requirement-evidence.md for original records/hashes and the recovered R-223908 expected dashboard label. A presentation-only Client correction and five unexecuted cases were added; no API/domain/refactor/JWT changes were made in this turn. The itemized deferred API checklist remains absent. Source-freeze validation copies and normalization are recorded in the frozen README; previous implementation detail follows.

# Final development checkpoint — 2026-11-27

Source editing/static inspection only. No repository execution, installs, tests, TypeScript, lint, builds, browser automation, provider/DB calls, credential changes, commits, pushes, merges or deployments. Broadcast remains unconditionally disabled; renewal startup remains unregistered. All tests, including newly authored ones, are NOT EXECUTED.

## Provider MessageID capture

sendMarketingEmail now returns MarketingDeliveryResult {outcome,messageId?}. Its sole application consumer is processLeaseRenewalRenter; all known tests/callers were updated. marketing-delivery-result.ts reuses the existing accepted/failed/uncertain/suppressed classifier, requires a real nonblank nonsandbox ID for sent, and preserves real IDs on unconfirmed results without promoting them to accepted. No UUID or provider ID is fabricated.

LeaseRenewalEvent gains optional messageId. Old records remain valid; no migration/replay is performed. The outcome and ID are written in the same update, conditioned on the existing renterId+cycle+processing state, with majority write concern. modifiedCount must be1. A rejected/no-match accepted write triggers only a conditional uncertain-state persistence attempt carrying the known ID; it does not call Postmark again, remove the cycle claim, or overwrite a terminal state. If both writes fail or no longer match, sanitized categorical diagnostics identify the cycle for operator reconciliation. An acknowledgement-lost accepted write can already be durable; the fallback's processing predicate protects it.

The Mongo record and Postmark API are not one transaction. A crash after provider acceptance but before receiving/persisting its response can still leave processing/uncertain without a MessageID. A prolonged DB outage can also prevent ID persistence. Preserve the claim; reconcile with provider activity under separately authorized access. Do not delete/reset records or infer that absent MessageID means not sent. No resend, lease reclamation, retry scheduler, external recovery store or new business policy was added.

## Archive rule and evidence

The supplied Section2.5–2.6 instruction (attachment55ffd42e-19c5-4926-900d-7b723c7cb24d) says eligibility requires no request with Status=Available; only Registered/Archived requests remain eligible. The persisted request schema stores Available/match/matched/deleted, with agentArchives held separately. Scoped archive entries do not establish a global Archived status. Therefore any fetched request still having status Available is now ineligible regardless of isActive/isDeleted/agentArchives flags. The existing candidate loader deliberately includes all deletion states, so hidden Available records cannot silently permit a send. No request/archive record is rewritten and no global archive mapping is invented.

This closes the previous ambiguous-archive delivery branch conservatively using the explicit rule. If product owners intend a soft-deleted or agent-scoped archived Available record to count as globally Archived, that exception still needs authoritative evidence and a separate approved model/mapping change. Registered/Archived status fixtures without an Available request remain eligible. No retrospective cycle sends are introduced.

## Section11 disposition

- Service decomposition: existing formatter/filter/access-presentation extractions retained. Remaining database/transaction/delivery orchestration extraction is PARTIALLY IMPLEMENTED and AWAITING EXECUTABLE VALIDATION/characterization. No speculative refactor was made.
- Deferred API fixes: the authoritative checklist is still absent from the supplied Section11 task and available scope notes. AWAITING AUTHORITATIVE REQUIREMENT EVIDENCE; no fabricated fixes or completion claim.
- R-223908: existing synthetic raw/display scope characterization is retained but NOT EXECUTED. A concrete approved expected outcome/reproduction is unavailable. AWAITING AUTHORITATIVE REQUIREMENT EVIDENCE and executable validation. No stored-scope rewrite or fabricated incident data.
- JWT: explicit HS256 verification and existing auth/CORS hardening remain implemented in source. Actual key rotation, session invalidation policy/order, monitoring and secure rollback are AWAITING OPERATIONAL ROLLOUT and executable validation. No secret generated/read/rotated, no session invalidated, and no dual-key/fallback policy invented. A rotation/session policy not already authorized must be confirmed before rollout.

## New authored cases — NOT EXECUTED

marketing-delivery-result.test.ts: accepted ID retained; blank/whitespace/undefined/null IDs remain uncertain; known uncertain ID preserved; failed/uncertain without ID; sandbox never accepted (9 table-expanded cases). lease-renewal-scheduler.test.ts adds accepted persistence failure with ID-preserving fallback/no second send, unmatched CAS/terminal protection, missing-ID acceptance rejection (3 cases). lease-renewal.test.ts adds Available despite inactive/deleted/agent archive flags (3 cases), and updates the archive test to explicit ineligible. Existing concurrent-claim, eligibility/reassignment, sent/uncertain/failed/suppressed, one-click/token/webhook and hard-guard tests remain authored and unexecuted. Actual Mongo write concern, unique indexes and concurrency require a trusted synthetic replica set.

## Handoff and statuses

The existing clean handoff is updated at a local checkpoint (path withheld) Original baseline SHAs, baseline reconstruction and security-normalized/export-redacted patch conventions remain unchanged. Previous incident evidence/checkpoints remain outside the handoff. No suspicious original content or raw removal payload is reintroduced. Email literal/author redactions apply only to exports. Existing dependency-resolution/lockfile/install instructions are preserved; no locks or dependencies were fabricated or regenerated.

acceptance-matrix.md classifies each requirement with the requested statuses; implemented in source never means acceptance verified. The registry-reviewed dependency configuration, trusted execution, actual build/test/lint/type checks, provider custom unsubscribe approval/DKIM/Broadcast stream verification, DocuSign scenarios, storage/report checks, DB unique indexes/transactions, encryption/workers/retention, operator reconciliation and product sign-off remain pending under their specific categories. No production readiness claimed.
