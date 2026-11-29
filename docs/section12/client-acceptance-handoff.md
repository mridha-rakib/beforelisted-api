# BeforeListed Phase 10 — where things stand and what we need from you

*Prepared 29 November 2026. Nothing has been released to the live site yet.*

## What we need from you (the short list)

1. **Permission to publish the code.** Your go-ahead to put the finished Phase 10 changes into the BeforeListed code repositories for review. Nothing goes live from this step.
2. **A test website.** Approval to create a private test copy of BeforeListed at `staging.beforelisted.com`, `api-staging.beforelisted.com` and `admin-staging.beforelisted.com`. Please tell us who manages your domain and hosting, so they can add these addresses or give us access. This may involve a small hosting cost, which we will confirm with you first.
3. **Postmark (email provider).** Please either invite us to your Postmark account or have the account owner follow our written steps. We need Postmark to:
   - approve a marketing ("Broadcast") email stream;
   - approve BeforeListed handling its own unsubscribe links;
   - let us send test emails to a few test inboxes we provide. No real customers will receive them.
4. **DocuSign.** Test access to the six referral PowerForms, so we can confirm each link opens correctly in Chrome and Safari with the right names filled in. We will not sign or submit anything.
5. **One sample monthly report (PDF)** that is safe to use on the test website.
6. **The "deferred API fixes" list from the last phase, if one exists.** We could not find a written list. If there isn't one, just tell us, and we will close the item with the four carry-overs we already completed.
7. **A release date and time.** Changing the site's login keys signs everyone out once, so please pick a quiet time.
8. **Your final sign-off**, after you review the test website.

## Finished and checked on our test setup

These work, and all automated checks pass (814 checks, none failing). You have not reviewed them on a website yet.

- New confirmation message after a request is submitted, with the Moving Discounts button (Section 1).
- Admin renter search by name or email, plus the Register Date column (Section 3).
- Welcome email update and the stable "latest market report" link (Section 4).
- Agent secondary email and CRM registration emails (Section 5). Each person gets their own copy; nobody is CC'd.
- Buyer Interest in forms and agent emails (Section 6).
- Direct Renters filter and All Market matching rules (Section 7).
- Moving Discounts wording, category icons, and the signup and request wording (Section 8).
- The six referral PowerForm links in emails, built so they no longer break in Chrome or Safari (Section 9).
- The All Market sharing window with optional agent notes, plus share history in Admin (Section 10).
- Code clean-up and tests (Section 11), and the full acceptance check (Section 12).

## Needs a check on the test website

Once the test website exists, we will check:
- the pages and emails above, end to end, using test accounts only;
- the login security change (rotating the login keys);
- that a rollback works.

We will then invite you to walk through it.

## Waiting on outside approval

- **Marketing emails and lease-renewal reminders** stay switched off until Postmark approves the Broadcast stream and BeforeListed's own unsubscribe handling, and we have verified the unsubscribe links on the test website. Nothing can switch them on by accident.
- **DocuSign referral links** have been checked by our tests, but not yet on the real DocuSign forms.
- **Icon and report storage** has not yet been tested against the real storage service.

## Information we are missing

- The deferred API fixes list (item 6 above), or confirmation that it does not exist.

## Work our team owns (no action needed from you)

- Preparing the code for review, setting up the test website once approved, and loading its private settings.
- Database checks before release, encryption keys and login keys.
- Release-day steps, monitoring afterwards, and rollback if needed.
- An older built-in default admin password has been removed. The test website's first admin account is now set up securely by our team.

## What we will ask you to approve

- Each section's wording and behaviour on the test website (Sections 1, 3, 4, 6, 8 and 10 especially).
- That test referral emails open the correct DocuSign forms in Chrome and Safari.
- The release date, and final sign-off before anything goes live.
