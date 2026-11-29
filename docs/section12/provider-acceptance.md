# External provider acceptance procedures — prepared, pending authorization (2026-11-29)

None of these checks has been performed. Each one needs explicit written authorization, a provider-test window on staging (`staging-deployment.md`) and **synthetic recipients only**. No real renter, agent or production mailbox may receive test mail. During this preparation no email was sent and no provider endpoint was called.

Record every result in the evidence log described at the end. A passing local mock is not provider acceptance.

## Postmark

Prerequisites, supplied by the client or the account owner per the sprint plan:
- Access to the relevant Postmark server, with permission to inspect Message Streams and configure webhooks, or an owner who performs those steps from these instructions.
- A test Broadcast stream and its Stream ID.
- A verified sender domain.
- API tokens loaded into the secret store.
- Approved synthetic test recipients.
- Access to Activity and Suppressions.

### P1. Transactional and marketing stream separation (can run without Broadcast approval)
1. Confirm in Postmark that `POSTMARK_MESSAGE_STREAM` names a **Transactional** stream, and that any planned `POSTMARK_MARKETING_STREAM` is a different **Broadcast** stream.
2. Start the staging API with `POSTMARK_MESSAGE_STREAM=broadcast` and confirm it refuses to start (`Unsafe production configuration`). Restore the correct value.
3. With sandbox mode off, trigger a synthetic transactional email (for example, a registration OTP to a synthetic recipient). In Activity, confirm it appears on the transactional stream only.
4. Confirm that no marketing send can be triggered. The Admin marketing action must fail with "Marketing delivery is disabled pending unsubscribe integration" while `requireSupportedUnsubscribeIntegration()` is in place.

### P2. Broadcast approval (account owner)
1. The owner requests a Broadcast stream for the BeforeListed server and records Postmark's written approval and the Stream ID.
2. Evidence: the approval text or ticket reference, the stream type shown as Broadcast, and the date.

### P3. Custom unsubscribe-management approval (account owner)
1. Request Postmark support approval for self-managed unsubscribes ("Manage unsubscribes on your own") on the Broadcast stream. Postmark's managed mode adds its own footer and headers, which conflict with the application's custom one-click endpoint.
2. Evidence: Postmark's written approval and a screenshot of the stream setting.
3. Until P2 and P3 are both approved, marketing activation stays blocked (see `rollout-checklist.md`).

### P4. One-click unsubscribe headers (needs P2, P3 and a separately reviewed activation build)
1. Configure the staging secrets listed in `operational-readiness.md` under "Marketing activation configuration". Use HTTPS `MARKETING_UNSUBSCRIBE_ONE_CLICK_URL` = `https://api-staging.beforelisted.com/api/v1/renter/marketing/one-click`, with no query string.
2. Send one marketing email to a synthetic recipient. This requires the reviewed build that lifts the guard, and that build is out of scope until approval.
3. From the raw received message, confirm:
   - exactly one HTTPS `List-Unsubscribe` URI, carrying an opaque token and no email address or ID;
   - `List-Unsubscribe-Post: List-Unsubscribe=One-Click`;
   - a visible unsubscribe footer with the postal address;
   - no tracked or rewritten token links.
4. `POST` the header URL with body `List-Unsubscribe=One-Click`, once form-encoded and once multipart:
   - Expect 200 with no redirect and no cookies or auth.
   - The renter must become Unsubscribed (origin renter) with the timestamp set once.
   - Repeating the request leaves the timestamp unchanged.
   - `GET` and `HEAD` return 405.
5. Confirm the edge or APM does not log the query string for this route.

### P5. DKIM coverage
1. Confirm the sender domain shows DKIM verified, and the Return-Path is configured, in Postmark.
2. In the raw message from P4, confirm `DKIM-Signature: d=` matches the sending domain, and that its `h=` list includes `List-Unsubscribe` and `List-Unsubscribe-Post`. RFC 8058 requires both headers to be signed.
3. Confirm a receiving mailbox reports `dkim=pass`.

### P6. Marketing preference synchronization
1. Register the subscription-change webhook on the Broadcast stream. Use `https://api-staging.beforelisted.com/api/v1/renter/marketing/postmark/subscription-change` with HTTP Basic credentials (`POSTMARK_MARKETING_WEBHOOK_USERNAME` and `_PASSWORD`) from the secret store.
2. Confirm that requests without credentials, or with wrong ones, are rejected.
3. Using Postmark's synthetic flows, unsubscribe a synthetic recipient, then simulate a spam complaint. Confirm each:
   - sets the renter to Unsubscribed with the provider origin;
   - is not reversible by an Admin;
   - leaves transactional email subscriptions unchanged.
4. Confirm a Postmark resubscribe or suppression removal does **not** reactivate a local opt-out.
5. Compare the Admin marketing report with Postmark Suppressions for the synthetic recipients and record any mismatch.

### P7. Provider MessageID reconciliation
1. For each synthetic delivery in P1–P6, record the stored outcome (`accepted` with MessageID, `suppressed`, or `uncertain`).
2. Look up each MessageID in Postmark Activity (recipient, time window, stream) and confirm they match.
3. Force an uncertain outcome. For example, use an invalid token in a dedicated test container. Then follow the reconciliation procedure in `operational-readiness.md` ("Provider MessageID reconciliation"). Confirm that nothing resends automatically and that the claim and record are preserved.

## DocuSign (Section 9)

Prerequisites: test access to the six PowerForms, designated synthetic test accounts, and the Postmark provider window (P1). The source holds account `2fa1c66f-6e37-4041-962b-95d8532ef250` and the six PowerForm IDs exactly as specified in the Phase 10 instructions, Section 9.

For **each** of the six referral scenarios:
1. Create the scenario on staging with synthetic renter and agent accounts whose names contain spaces and at least one apostrophe or hyphen.
2. Trigger the referral email (Template 16 or 29 as specified) to a synthetic mailbox through Postmark.
3. In the received email, confirm:
   - the link host is `powerforms.docusign.net`;
   - the PowerForm ID matches the instruction table for that scenario;
   - `env=na1` and the account ID are present;
   - spaces are encoded as `+` and there are no `%20` breaks;
   - the field names are `ReferringAgentName`, `ClosingAgentName` and `RenterName` as specified.
4. Open the link in **Chrome** (desktop) and **Safari** (macOS, plus iOS if available). It must open the PowerForm, with no download prompt and no error page. The three names must be pre-filled exactly.
5. Scenario 5: confirm `ClosingAgentName` is the renter's registered agent.
6. Confirm that an unlisted scenario produces no link (fail-closed), and that the email still sends without a fallback link.
7. Do not submit or sign envelopes that would create real referral records. Close each form after it pre-fills.

Evidence per scenario: the scenario number, PowerForm ID, a screenshot from each browser, the date and the tester.

## Storage

Prerequisites: the staging bucket and a scoped key (`staging-deployment.md`).

1. **Upload:** as a staging Admin, upload a PNG, a JPEG and a WebP category icon (each ≤ 1 MB). Confirm the stored object is created under the icon prefix with the correct `Content-Type`, and that the public URL serves it.
2. **Replace:** upload a new icon for the same category. Confirm the category points to the new URL and the Client shows the new icon. Record whether the old object is retained or removed.
3. **Rejection:** an SVG, a renamed non-image file and a file over 1 MB are refused, and nothing is written to the bucket.
4. **Default fallback:** delete or break one icon URL. The Client must show the default Truck, Wifi or Tag icon, with no broken image.
5. **Public report access:** upload a sample monthly PDF through the Admin. Confirm the public reports list shows it and the object serves as `application/pdf`.
6. **Latest-report redirect:** `GET https://staging.beforelisted.com/report/latest` returns 302 to `https://beforelisted.com/Market-Reports/<file>.pdf` (see the staging note on production-form links), and returns 404 when no active report exists.
7. **Permissions:** confirm the staging key cannot list or write production buckets, that objects intended to be private are not publicly listable, and that bucket listing is disabled publicly.

## Evidence log

For each check, record:
- the ID (P1–P7, DocuSign scenario number, or Storage 1–7);
- the date and the tester;
- the environment and build;
- the authorization reference;
- the result (pass, fail or blocked);
- the evidence location;
- follow-up actions.

Store screenshots and raw headers in the project's restricted evidence store, not in source control. Redact tokens from header captures.
