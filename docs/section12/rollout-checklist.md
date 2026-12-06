# Operational rollout checklist — ordered, not executed (2026-11-29)

Each step names its owner, its gate (what must be true before it starts) and its evidence. Do not start a step until the previous step's evidence is recorded. Marketing delivery stays hard-disabled and the renewal scheduler stays unregistered throughout Phases A–D. Only Phase E covers them, and Phase E needs a separately reviewed source change plus written approvals.

Detailed procedures live in:
- `staging-deployment.md`;
- `provider-acceptance.md`;
- `operational-readiness.md` (JWT rotation, workers, reconciliation, rollback);
- `../secondary-copy-outbox-integration.md`.

## Phase A — release candidate and staging (development team)

1. **Integrate the release candidate.** Apply the reviewed patches to a branch created from each repository's current default branch, as documented in `results/release-candidate/README.md` beside the validation copy. Open pull requests and get review approval. *Gate:* the client authorizes commits and pushes. *Evidence:* PR links and CI results.
2. **Stand up staging.** Follow `staging-deployment.md`. *Gate:* infrastructure authorization. *Evidence:* health checks, the index listing and the startup log.
3. **Rehearse the JWT rotation on staging.** Rotate both staging secrets, confirm old tokens are rejected, confirm sign-in and refresh work, and confirm the frontends clear their sessions. *Evidence:* rehearsal notes.
4. **Rehearse rollback on staging.** Redeploy the previous image, confirm it reads the Phase 10 data, then redeploy the candidate. *Evidence:* rehearsal notes.
5. **Client acceptance walkthrough** on staging with synthetic accounts (`client-acceptance-handoff.md`). *Evidence:* the signed checklist.
6. **Provider acceptance** P1, P7 (transactional), DocuSign and Storage, inside an authorized window. *Evidence:* the provider evidence log.

## Phase B — production prerequisites (infrastructure owner and development team)

7. **Database topology.** Confirm production MongoDB is a replica set (or a sharded cluster) with majority write concern, and record the server version. *Gate:* this must hold before any Phase 10 build runs. A standalone server breaks the outbox, share-event and owner-match transactions.
8. **Index plan.** On a fresh restore of production data in an isolated environment (separately authorized), start the candidate API with `autoIndex` and record which indexes build. Pay particular attention to the new unique indexes `all_market_shares.eventId` and `lease_renewal_events(renterId, cycle)`, plus the outbox identity keys. Resolve any duplicate through a reviewed decision; never delete records just to make an index build. *Evidence:* the index diff and duplicate report.
9. **Migrations.**
   - The agent email-subscription field migration runs at every startup and is idempotent.
   - Run `scripts/backfill-grant-scope-at-match.ts` as a dry run against the restored copy and review the output. Run `--apply` in production only with approval, and keep the output.
   - No marketing-preference backfill is performed; absent values read as Active.
10. **Secondary-copy encryption keys.**
    - Generate the production keyring (`SECONDARY_COPY_KEYS`, `SECONDARY_COPY_ACTIVE_KEY_VERSION`) and a stable `SECONDARY_COPY_IDENTITY_KEY` inside the secret manager.
    - Set the agreed `SECONDARY_COPY_RETENTION_HOURS`.
    - Every API node gets identical values.
    - Record the key versions only, never the values.
11. **Other production configuration.** The production startup safeguards will refuse to boot unless:
    - `JWT_SECRET` ≠ `JWT_REFRESH_SECRET`;
    - `POSTMARK_MESSAGE_STREAM` is the transactional stream, not `broadcast`;
    - `CLIENT_URL` and every `CORS_ORIGINS` entry are bare HTTPS origins;
    - the keyring is valid;
    - `ENABLE_SCHEDULED_JOBS` and `ENABLE_OUTBOX_WORKERS` are each set explicitly to `true` or `false`;
    - `PUBLIC_API_BASE_URL`, if set, is an HTTPS URL without query or credentials. It is mandatory when `CLIENT_URL` is not `beforelisted.com`/`www.beforelisted.com`.

    **To preserve current production behaviour, set `ENABLE_SCHEDULED_JOBS=true` and `ENABLE_OUTBOX_WORKERS=true` in production before deploying this build.** Earlier builds started all background work implicitly whenever `NODE_ENV=production`. This build starts nothing unless configured, and refuses to boot in production if either flag is missing. If several API nodes run, decide whether every node runs the jobs (current behaviour, guarded by the jobs' existing claims) or only a designated node. Record that decision.

    Do not set `ADMIN_BOOTSTRAP_PASSWORD` in production. The administrator already exists, and the variable would only be ignored, with a warning.

    Verify the target configuration against these rules **before** deploying, so the release does not fail at startup. *Evidence:* a configuration review sign-off with values redacted.

## Phase C — production deployment (development team, inside an agreed window)

12. **Announce the window.** If JWT rotation is included, users will be signed out once.
13. **Deploy the API** to every node with identical configuration. Watch the startup log for:
    - "Bootstrapping application...";
    - no `Unsafe production configuration` or keyring errors;
    - the indexes built;
    - the workers scheduled (CRM outbox every minute, secondary-copy recovery every 10 s, search confirmation every 5 minutes, Upcoming expansion reminder, expiration).
14. **Outbox worker check.** In the first 30 minutes, confirm the CRM and secondary-copy recovery jobs log no repeated failures, and that new registrations create outbox records which reach a terminal state with MessageIDs.
15. **Rotate JWT secrets (if scheduled).** Use the coordinated procedure in `operational-readiness.md`: deploy both new secrets to all nodes at once. Never restore a possibly exposed key during rollback.
16. **Deploy the Admin, then the Client.** Both are built with the production `NEXT_PUBLIC_API_BASE_URL`.
17. **Smoke test** with designated test accounts:
    - sign-in and refresh;
    - request submission;
    - agent matching;
    - Admin renter search;
    - the `/report/latest` redirect;
    - a category icon render.

## Phase D — post-deployment monitoring (development team)

18. **For 7 days, monitor:**
    - outbox records stuck in pending or uncertain;
    - share-event outcomes;
    - search-confirmation sweep failure counts;
    - the 401/403 rate after JWT rotation;
    - CORS rejections.
19. **Reconcile.** Reconcile any uncertain delivery through the MessageID procedure. Do not resend automatically.

## Phase E — marketing activation and renewal scheduling (blocked; requires approvals)

20. **Marketing delivery prerequisites.** All of the following are required:
    - Postmark Broadcast approval (P2);
    - custom unsubscribe-management approval (P3);
    - verified one-click headers and DKIM `h=` coverage on staging (P4, P5);
    - webhook synchronization verified (P6);
    - the marketing secrets loaded;
    - a separately reviewed source change that lifts `requireSupportedUnsubscribeIntegration()`;
    - owner sign-off and an activation window.

    No configuration flag alone enables marketing delivery.
21. **Renewal scheduler prerequisites.** All of the following are required:
    - marketing activation complete (Template 40a uses the Broadcast stream);
    - `lease_renewal_events(renterId, cycle)` unique index verified in production;
    - monitoring for stale processing and uncertain cycles agreed;
    - a separately reviewed change that registers `startLeaseRenewalJob()` in **one designated worker only**, never in every web process;
    - owner sign-off.

    No catch-up of missed cycles.
22. **Deactivation.** To stop either feature, use the reviewed reverse change plus reconciliation of in-flight cycles. Never delete cycle claims.

## Rollback and reconciliation (any phase)

- **Application:** redeploy the previous build artifacts (API first if the API is the cause; otherwise the frontend that regressed). Phase 10 schema changes are additive.
- **Data:** do not drop new collections or indexes during rollback. Keep the outbox, share-event and renewal records for reconciliation.
- **Configuration:** fix the unsafe value. Never weaken a startup safeguard.
- **JWT:** keep the newly rotated keys. If keys must change again, use another fresh pair and another sign-in window.
- **Reconciliation:** for each uncertain outbox or share outcome, look up Postmark Activity, record the MessageID or a "not sent" finding, and only then decide on a manual resend.
