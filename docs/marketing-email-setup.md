# Current marketing source readiness

See section12/marketing-readiness.md for the prepared RFC8058 endpoint, custom-only header helper, unchanged activation block, provider approval, logging/privacy requirements, scheduler reconciliation and unexecuted tests. Earlier notes that one-click source is absent are superseded; provider support approval and DKIM/stream verification are still absent.

# Marketing email foundation: integration notes

Marketing submission is disabled in code until the unsubscribe integration is
resolved. Postmark-managed Broadcast streams add their own footer link; Postmark
must approve self-managed unsubscribes before that mode can be used, and that
mode requires one-click List-Unsubscribe headers. Do not remove the delivery
guard without a reviewed solution and synthetic provider tests.

Use the deployment secret store for `MARKETING_UNSUBSCRIBE_SECRET` (a distinct,
random secret of at least 32 characters) and
`POSTMARK_MARKETING_WEBHOOK_PASSWORD` (at least 32 characters). Configure
`POSTMARK_MARKETING_WEBHOOK_USERNAME`, `POSTMARK_MARKETING_STREAM`, and
`MARKETING_UNSUBSCRIBE_PAGE_URL` for the intended environment. The latter must
be the HTTPS URL of the client `/marketing/unsubscribe` page without a query or
fragment. Do not put credentials or signing secrets in source control.

The Postmark stream ID must be verified as a Broadcast stream in the relevant
Postmark server; it must be separate from the transactional stream. Configure
the stream's Subscription Change webhook with HTTPS Basic Authentication,
using the same webhook username and password, pointing to
`/api/v1/renter/marketing/postmark/subscription-change` (adjust the prefix to
the deployment's configured API base path). Postmark recommends Basic Auth and
network allowlisting; it does not sign outbound webhook requests. Verify the
webhook using a dedicated Postmark test server and synthetic recipients.

The unsubscribe link contains an authenticated-encrypted purpose-specific token in its fragment;
the client sends it in a POST body, never as a URL query parameter. Rotating
the encryption secret invalidates previously issued links. Previously issued signed-only tokens are not accepted by this implementation; no existing links should be replaced without a migration decision. No expiration or token
rotation policy has been specified; review this behavior before any campaign.

Legacy renter records without `marketing_emails` are treated as Active in the
listing, report, and marketing sender. There is no automatic backfill. Any
future backfill must target only missing fields, be reviewed against concurrent
opt-outs, and must not run against a real database without explicit approval.
Admin reactivation of an admin-originated unsubscribe clears its source and date;
renter-originated unsubscribes cannot be reactivated by an admin.

The webhook accepts recipient-originated manual suppressions and spam complaints
from the configured stream. It returns an error when an email does not resolve
to exactly one active renter, because renter email is not uniquely indexed.
Review duplicate-recipient handling and Postmark retries before enabling it.
Do not use this foundation for a campaign until concurrent opt-out/send ordering,
link tracking, the browser flow, and real Broadcast suppression are tested.
Postmark approval for custom unsubscribe management and RFC 8058 one-click
headers and endpoint are not implemented or verified. The sender remains disabled.
When submission is enabled, the transport rechecks current eligibility before
each provider attempt. An opt-out after that check or after provider acceptance
cannot be guaranteed to stop an already-submitted message.
