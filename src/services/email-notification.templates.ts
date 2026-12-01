// file: src/services/email-notification.templates.ts

import type {
  IMatchCompatibilitySummary,
  IRenterOpportunityFoundRegisteredAgentPayload,
} from "./email-notification.types.js";

import { emailSiteUrl, renderEmailLogo } from "./email-branding.js";

// ============================================
// AGENT NOTIFICATION EMAIL TEMPLATE
// ============================================

/**
 * Email template for agents about new pre-market request
 * WITHOUT renter information
 * Both Grant Access and Normal agents receive same template
 */
function footerLinks(brandColor: string): string {
  return `
            <p style="margin: 6px 0 0 0;">
                <a href="mailto:support@beforelisted.com" style="color: ${brandColor}; text-decoration: none;">Contact Us</a> |
                <a href="${emailSiteUrl("/privacy-policy")}" style="color: ${brandColor}; text-decoration: none;">Privacy Policy</a> |
                <a href="${emailSiteUrl("/terms-conditions")}" style="color: ${brandColor}; text-decoration: none;">Terms and Conditions</a>
            </p>
`;
}

function renderBrokerFeeMarkup(brokerFee?: string): string {
  return brokerFee
    ? `<p><strong>Broker Fee:</strong> ${escapeHtml(brokerFee === "Talk to Renter First" ? "Reach out to agent to verify" : brokerFee)}</p>`
    : "";
}

function renderMatchCompatibilitySummary(
  matchSummary?: IMatchCompatibilitySummary,
  brokerFee?: string,
): string {
  if (!matchSummary) {
    return "";
  }

  const compatibilityMisses = matchSummary.compatibilityMisses
    .map(item => item.trim())
    .filter(Boolean)
    .map(escapeHtml);
  // This is already filtered by the matching engine. Do not use
  // `preferenceDetails` here: that field contains the renter's full priority
  // list, including preferences the apartment did not meet.
  const preferenceMatches = matchSummary.preferenceMatches
    .map(item => escapeHtml(item.trim()))
    .filter(Boolean);
  const formatDate = (value?: Date | string) => value
    ? escapeHtml(new Date(value).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }))
    : "N/A";
  const rent = typeof matchSummary.rent === "number"
    ? `$${matchSummary.rent.toLocaleString("en-US")}`
    : "N/A";

  return `
            <div class="match-summary">
                <p><strong>Compatibility Misses:</strong> ${compatibilityMisses.length ? compatibilityMisses.join(", ") : "None"}</p>
                <p><strong>Preference Matches:</strong> ${preferenceMatches.length ? preferenceMatches.join(", ") : "None"}</p>
                <p><strong>Rent:</strong> ${rent}</p>
                ${renderBrokerFeeMarkup(brokerFee)}
                <p><strong>Moving Date:</strong> Earliest ${formatDate(matchSummary.movingDateEarliest)} / Latest ${formatDate(matchSummary.movingDateLatest)}</p>
            </div>
`;
}

export function preMarketAgentNotificationTemplate(
  agentName: string,
  listingTitle: string,
  listingDescription: string,
  location: string,
  serviceType: string,
  listingUrl: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>New Pre-Market Listing Available</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .greeting strong {
            color: ${brandColor};
        }
        .notification-box {
            background-color: #f0f8fa;
            border-left: 4px solid ${brandColor};
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .notification-box h2 {
            margin: 0 0 10px 0;
            color: ${brandColor};
            font-size: 18px;
        }
        .listing-details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .listing-details p {
            margin: 8px 0;
            font-size: 14px;
        }
        .listing-details strong {
            color: ${brandColor};
            display: inline-block;
            min-width: 100px;
        }
        .cta-button {
            display: inline-block;
            background-color: ${brandColor};
            color: #ffffff;
            padding: 12px 30px;
            text-decoration: none;
            border-radius: 4px;
            margin: 20px 0;
            font-weight: 600;
            transition: background-color 0.3s;
        }
        .cta-button:hover {
            opacity: 0.9;
        }
        .info-text {
            font-size: 13px;
            color: #666;
            margin: 15px 0;
        }
        .divider {
            border: none;
            border-top: 1px solid #eee;
            margin: 20px 0;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <!-- Header -->
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>&#128276; New Opportunity</h1>
        </div>

        <!-- Content -->
        <div class="content">
            <div class="greeting">
                Hi <strong>${agentName}</strong>,
            </div>

            <!-- Listing Details (WITHOUT Renter Info) -->
            <div class="listing-details">
                <p>
                    <strong>Title:</strong><br>
                    ${listingTitle}
                </p>
                <p>
                    <strong>Description:</strong><br>
                    ${listingDescription}
                </p>
                <p>
                    <strong>Location:</strong><br>
                    ${location}
                </p>
            </div>

            <!-- Call to Action -->

            <div class="info-text">
                <strong>Note:</strong> Renter details will be available after you request access and complete the verification process.
            </div>

            <div class="divider"></div>

            <p style="margin: 0; color: #666; font-size: 14px;">
                Best regards,<br>
                <strong style="color: ${brandColor};">The BeforeListed Team</strong>
            </p>
        </div>

        <!-- Footer -->
        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for admin about new pre-market request
 * WITH full renter information
 */
export function preMarketAdminNotificationTemplate(
  listingTitle: string,
  listingDescription: string,
  location: string,
  serviceType: string,
  renterName: string,
  renterEmail: string,
  renterPhone: string,
  listingUrl: string,
  preMarketRequestId: string,
  requestId: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>New Pre-Market Request - Admin Notification</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 700px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .admin-badge {
            display: inline-block;
            background-color: #ffd700;
            color: #333;
            padding: 5px 10px;
            border-radius: 4px;
            font-size: 12px;
            font-weight: 600;
            margin-bottom: 15px;
        }
        .notification-box {
            background-color: #fff3cd;
            border-left: 4px solid #ffc107;
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .notification-box h2 {
            margin: 0 0 10px 0;
            color: #333;
            font-size: 18px;
        }
        .section {
            margin: 25px 0;
        }
        .section h3 {
            color: ${brandColor};
            border-bottom: 2px solid ${brandColor};
            padding-bottom: 10px;
            margin: 0 0 15px 0;
            font-size: 16px;
        }
        .details-table {
            width: 100%;
            border-collapse: collapse;
        }
        .details-table tr {
            border-bottom: 1px solid #eee;
        }
        .details-table td {
            padding: 12px 0;
        }
        .details-table td:first-child {
            font-weight: 600;
            color: ${brandColor};
            width: 150px;
        }
        .renter-info-box {
            background-color: #f0f8fa;
            border: 2px solid ${brandColor};
            padding: 15px;
            border-radius: 4px;
            margin: 15px 0;
        }
        .renter-info-box p {
            margin: 8px 0;
        }
        .cta-button {
            display: inline-block;
            background-color: ${brandColor};
            color: #ffffff;
            padding: 12px 30px;
            text-decoration: none;
            border-radius: 4px;
            margin: 20px 0;
            font-weight: 600;
            transition: background-color 0.3s;
        }
        .cta-button:hover {
            opacity: 0.9;
        }
        .request-id {
            background-color: #f9f9f9;
            padding: 10px;
            border-radius: 4px;
            font-family: monospace;
            font-size: 12px;
            color: #666;
            margin: 10px 0;
        }
        .divider {
            border: none;
            border-top: 1px solid #eee;
            margin: 20px 0;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <!-- Header -->
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>&#9881;&#65039; Admin Notification</h1>
        </div>

        <!-- Content -->
        <div class="content">
            <div class="admin-badge">ADMIN ONLY</div>

            <!-- Request ID -->
            <div>
                <strong>Request ID:</strong>
                <div class="request-id">${requestId}</div>
            </div>

            <!-- Listing Details Section -->
            <div class="section">
                <h3>&#128203; Listing Details</h3>
                <table class="details-table">
                    <tr>
                        <td>Title</td>
                        <td>${listingTitle}</td>
                    </tr>
                    <tr>
                        <td>Description</td>
                        <td>${listingDescription}</td>
                    </tr>
                    <tr>
                        <td>Location</td>
                        <td>${location}</td>
                    </tr>
                    <tr>
                        <td>Service Type</td>
                        <td>${serviceType}</td>
                    </tr>
                </table>
            </div>

            <!-- Renter Information Section (ADMIN ONLY) -->
            <div class="section">
                <h3>&#128100; Renter Information</h3>
                <div class="renter-info-box">
                    <p>
                        <strong>Name:</strong> ${renterName}
                    </p>
                    <p>
                        <strong>Email:</strong> <a href="mailto:${renterEmail}">${renterEmail}</a>
                    </p>
                    <p>
                        <strong>Phone:</strong> ${renterPhone}
                    </p>
                </div>
            </div>

            <!-- Action Required -->
            <div class="section">
                <h3>&#128204; Action Required</h3>
                <p>Review this request and take appropriate action:</p>
                <ul style="padding-left: 20px;">
                    <li>Monitor agent interest and match requests</li>
                    <li>Approve or deny agent access requests</li>
                    <li>Manage payment for access (free or paid)</li>
                    <li>Support renter and agent throughout the process</li>
                </ul>
            </div>

            <div class="divider"></div>

            <p style="margin: 0; color: #666; font-size: 14px;">
                System automated notification,<br>
                <strong style="color: ${brandColor};">BeforeListed Admin</strong>
            </p>
        </div>

        <!-- Footer -->
        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for renter after submitting a pre-market request
 */
export function renterRequestConfirmationTemplate(
  renterName: string,
  taggedAgentFullName: string,
  taggedAgentTitle: string,
  taggedAgentBrokerage: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const firstName = renterName?.trim().split(" ")[0] || renterName;
  const safeFirstName = escapeHtml(firstName || "there");
  const safeTaggedAgentFullName = escapeHtml(taggedAgentFullName || "Your Agent");
  const safeTaggedAgentTitle = escapeHtml(
    taggedAgentTitle || "Licensed Real Estate Agent",
  );
  const safeTaggedAgentBrokerage = escapeHtml(taggedAgentBrokerage || "BeforeListed");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Your request has been received &ndash; BeforeListed</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .notification-box {
            background-color: #f0f8fa;
            border-left: 4px solid ${brandColor};
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .notification-box h2 {
            margin: 0 0 10px 0;
            color: ${brandColor};
            font-size: 18px;
        }
        .note-title {
            font-weight: 600;
            margin: 20px 0 10px 0;
            color: ${brandColor};
        }
        .notes-list {
            margin: 0 0 20px 18px;
            padding: 0;
            color: #555;
        }
        .notes-list li {
            margin: 8px 0;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Your request has been received</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>Thanks for submitting your request on BeforeListed&trade;.</p>
            <p>Based on the information you provided, your request has been forwarded to ${safeTaggedAgentFullName}, ${safeTaggedAgentTitle} with ${safeTaggedAgentBrokerage} for review.</p>
            <p>You may hear from your agent once they review your criteria and, if applicable, once required disclosures or agreements are completed.</p>

            <div class="note-title">Please note:</div>
            <ul class="notes-list">
                <li>BeforeListed&trade; is a renter-initiated intake website.</li>
                <li>Requests focused on opportunities that may not be publicly advertised may take longer than on-market searches.</li>
                <li>You will be notified if a relevant opportunity is identified.</li>
                <li>Other licensed agents may be involved only with your consent and required disclosures.</li>
                <li>A broker fee is payable only if you successfully rent an apartment presented by a licensed agent with required disclosures.</li>
                <li>A check-in email with a confirmation link will be sent every 14 days from your last interaction. Please click the link to keep your request active. Unconfirmed requests may be archived.</li>
            </ul>

            <p>If you have questions, you may reply directly to this email.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for renter when a request expires
 */
export function renterRequestExpiredTemplate(
  renterName: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const firstName = renterName?.trim().split(" ")[0] || renterName;
  const safeFirstName = escapeHtml(firstName);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Your BeforeListed Request Has Expired</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .notification-box {
            background-color: #f0f8fa;
            border-left: 4px solid ${brandColor};
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .notification-box h2 {
            margin: 0 0 10px 0;
            color: ${brandColor};
            font-size: 18px;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Your BeforeListed Request Has Expired</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>Requests are time-limited to ensure agents are working with up-to-date information and active housing needs. No further action will be taken on this request.</p>

            <p>If you're still searching for an apartment, you're welcome to submit a new request at any time.</p>

            <p>Thank you for using BeforeListed, and we wish you the best of luck with your search.</p>

            <p>Best regards,<br>Tuval<br><strong>BeforeListed</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for registered/referral agent when renter submits a request
 */
export function agentRenterRequestConfirmationTemplate(
  agentName: string,
  renterName: string,
  renterEmail: string,
  renterPhoneNumber: string,
  requestId: string,
  marketScope: string,
  minPrice: string,
  maxPrice: string,
  earliestDate: string,
  latestDate: string,
  bedrooms: string,
  bathrooms: string,
  location: string,
  features: string,
  preferencesByOrder: string,
  submittedAt: string,
  purchaseTimeline?: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const dashboardLink = emailSiteUrl("/agent/dashboard");
  const firstName = agentName?.trim().split(" ")[0] || agentName;
  const safeFirstName = escapeHtml(firstName);
  const safeRenterName = escapeHtml(renterName || "N/A");
  const safeRenterEmail = escapeHtml(renterEmail || "N/A");
  const safeRenterPhoneNumber = escapeHtml(renterPhoneNumber || "N/A");
  const safeRequestId = escapeHtml(requestId || "N/A");
  const safeMarketScope = escapeHtml(marketScope || "N/A");
  const safeMinPrice = escapeHtml(minPrice || "N/A");
  const safeMaxPrice = escapeHtml(maxPrice || "N/A");
  const safeEarliestDate = escapeHtml(earliestDate || "N/A");
  const safeLatestDate = escapeHtml(latestDate || "N/A");
  const safeBedrooms = escapeHtml(bedrooms || "N/A");
  const safeBathrooms = escapeHtml(bathrooms || "N/A");
  const safeLocation = escapeHtml(location || "N/A");
  const safeFeatures = escapeHtml(features || "Not specified");
  const safePreferencesByOrder = escapeHtml(
    limitPreferencesByOrder(preferencesByOrder),
  );
  const safeSubmittedAt = escapeHtml(submittedAt || "N/A");
  const buyerInterestLine = purchaseTimeline
    ? `<p><strong>Buyer interest:</strong><br> Renter indicated intent to buy and interest in upcoming sales<br> <strong>Purchase Timeline:</strong> ${escapeHtml(purchaseTimeline)}</p>`
    : `<p><strong>Buyer interest:</strong><br> None</p>`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>New renter request submitted | BeforeListed&trade;</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .notification-box {
            background-color: #f0f8fa;
            border-left: 4px solid ${brandColor};
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .notification-box h2 {
            margin: 0 0 10px 0;
            color: ${brandColor};
            font-size: 18px;
        }
        .details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .details p {
            margin: 8px 0;
            font-size: 14px;
        }
        .details strong {
            color: ${brandColor};
            display: inline-block;
            min-width: 140px;
        }
        .note-title {
            font-weight: 600;
            margin: 20px 0 10px 0;
            color: ${brandColor};
        }
        .referral-note-title {
            font-weight: 600;
            margin: 20px 0 10px 0;
            color: #777;
        }
        .referral-note-text {
            color: #777;
        }
        .notes-list {
            margin: 0 0 20px 18px;
            padding: 0;
            color: #555;
        }
        .notes-list li {
            margin: 8px 0;
        }
        .cta-wrap {
            text-align: center;
            margin: 14px 0 20px 0;
        }
        .cta-button {
            display: inline-block;
            background: ${brandColor};
            color: #ffffff !important;
            text-decoration: none;
            font-weight: 600;
            padding: 12px 24px;
            border-radius: 6px;
        }
        .footer-note {
            font-size: 12px;
            color: #777;
            margin-top: 20px;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>New renter request submitted</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>A renter who registered with you has submitted a new intake request using the BeforeListed&trade; website.</p>

            <div class="note-title">Renter contact information:</div>
            <div class="details">
                <p>
                    <strong>Name:</strong><br>
                    ${safeRenterName}
                </p>
                <p>
                    <strong>Email:</strong><br>
                    <a href="mailto:${safeRenterEmail}">${safeRenterEmail}</a>
                </p>
                <p>
                    <strong>Phone:</strong><br>
                    ${safeRenterPhoneNumber}
                </p>
                ${buyerInterestLine}
            </div>

            <div class="note-title">Request details:</div>
            <div class="details">
                <p>
                    <strong>Request ID:</strong><br>
                    ${safeRequestId}
                </p>
                <p>
                    <strong>Market Scope:</strong><br>
                    ${safeMarketScope}
                </p>
                <p>
                    <strong>Budget:</strong><br>
                    ${safeMinPrice} - ${safeMaxPrice}
                </p>
                <p>
                    <strong>Move Date:</strong><br>
                    ${safeEarliestDate} - ${safeLatestDate}
                </p>
                <p>
                    <strong>Bedrooms:</strong><br>
                    ${safeBedrooms}
                </p>
                <p>
                    <strong>Bathrooms:</strong><br>
                    ${safeBathrooms}
                </p>
                <p>
                    <strong>Location:</strong><br>
                    ${safeLocation}
                </p>
                <p>
                    <strong>Features:</strong><br>
                    ${safeFeatures}
                </p>
                <p>
                    <strong>Preferences By Order:</strong><br>
                    ${safePreferencesByOrder}
                </p>
                <p>
                    <strong>Submitted:</strong><br>
                    ${safeSubmittedAt}
                </p>
            </div>

            <p>You may review full details in the BeforeListed&trade; Agent dashboard.</p>
            <div class="cta-wrap">
                <a href="${dashboardLink}" class="cta-button">Go to Agent Dashboard</a>
            </div>

            <div class="note-title">Please note:</div>
            <ul class="notes-list">
                <li>The request was renter-initiated.</li>
                <li>Outreach may begin only after all required agency disclosures and agreements are completed.</li>
                <li>Collaboration with another licensed agent requires renter consent and required disclosures.</li>
            </ul>

            <div class="referral-note-title">Referral reminder:</div>
            <p class="referral-note-text">If you choose to refer this renter to another licensed agent who uses the BeforeListed&trade; website, whether through or outside the website, and a transaction results, referral fees will apply as outlined in the BeforeListed&trade; Agent Agreement, subject to brokerage approval and payable only upon closing.</p>

            <p>Thank you,</p>
            <p><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for renter when registered agent finds an opportunity
 */
export function renterOpportunityFoundRegisteredAgentTemplate(
  renterName: string,
  registeredAgentFullName: string,
  registeredAgentTitle: string,
  registeredAgentBrokerage: string,
  registeredAgentEmail: string,
  registeredAgentPhone: string,
  opportunityDetails?: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
  additionalOpportunity: boolean = false,
  matchSummary?: IMatchCompatibilitySummary,
  brokerFee?: string,
): string {
  const currentYear = new Date().getFullYear();
  const firstName = renterName?.trim().split(" ")[0] || renterName;
  const safeFirstName = escapeHtml(firstName);
  const safeRegisteredAgentFullName = escapeHtml(
    registeredAgentFullName?.trim() || "N/A",
  );
  const safeRegisteredAgentTitle = escapeHtml(
    registeredAgentTitle?.trim() || "N/A",
  );
  const safeRegisteredAgentBrokerage = escapeHtml(
    registeredAgentBrokerage?.trim() || "N/A",
  );
  const safeRegisteredAgentEmail = escapeHtml(
    registeredAgentEmail?.trim() || "N/A",
  );
  const safeRegisteredAgentPhone = escapeHtml(
    registeredAgentPhone?.trim() || "N/A",
  );
  const safeOpportunityDetails = escapeHtml(opportunityDetails?.trim() || "");
  const opportunityDetailsMarkup = safeOpportunityDetails
    ? `
            <div class="agent-details">
                <p><strong>Message from the agent ${safeRegisteredAgentFullName}:</strong></p>
                <p>${safeOpportunityDetails}</p>
            </div>
`
    : "";
  const matchSummaryMarkup = renderMatchCompatibilitySummary(matchSummary, brokerFee);
  // A direct Match has no Find Matches context, so it only carries broker-fee
  // data. Placing this immediately after the optional message satisfies the
  // direct-match email requirement.
  const directMatchBrokerFeeMarkup = matchSummary
    ? ""
    : renderBrokerFeeMarkup(brokerFee);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${additionalOpportunity ? "An additional opportunity matching your request has been identified" : "An opportunity matching your request has been identified"} &ndash; BeforeListed</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .agent-details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .agent-details p {
            margin: 8px 0;
            font-size: 14px;
        }
        .match-summary {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 12px 15px;
            margin: 20px 0;
        }
        .match-summary p {
            margin: 8px 0;
            font-size: 14px;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>${additionalOpportunity ? "Additional Opportunity Found" : "Opportunity Found"}</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>Good news!</p>

            <p>Your registered agent has indicated through the BeforeListed&trade; website that ${additionalOpportunity ? "an additional opportunity" : "an opportunity"} related to your request has been identified.</p>

            <p>This opportunity is based on the criteria you submitted and may not be publicly advertised.</p>

${opportunityDetailsMarkup}
${directMatchBrokerFeeMarkup}
${matchSummaryMarkup}

            <p>Your agent may reach out separately with additional details and next steps. No action is required from you at this time unless requested by your agent.</p>

            <p>If you prefer, you may also contact your registered agent directly:</p>

            <div class="agent-details">
                <p>${safeRegisteredAgentFullName}, ${safeRegisteredAgentTitle} with ${safeRegisteredAgentBrokerage}</p>
                <p>${safeRegisteredAgentEmail}</p>
                <p>${safeRegisteredAgentPhone}</p>
            </div>

            <p>As a reminder, a broker fee is only payable if you successfully rent an apartment presented to you by your agent, pursuant to the applicable agency and fee agreements.</p>

            <p>If you have any questions, you may reply directly to this email. Your reply will be delivered to your registered agent.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/** EMAIL TEMPLATE #6C: a registered agent matches their own All Market renter. */
export function registeredAgentAllMarketMatchTemplate(
  payload: IRenterOpportunityFoundRegisteredAgentPayload,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const firstName = escapeHtml(
    payload.renterName?.trim().split(/\s+/)[0] || "there",
  );
  const name = escapeHtml(payload.registeredAgentFullName?.trim() || "N/A");
  const title = escapeHtml(payload.registeredAgentTitle?.trim() || "N/A");
  const brokerage = escapeHtml(payload.registeredAgentBrokerage?.trim() || "N/A");
  const email = escapeHtml(payload.registeredAgentEmail?.trim() || "N/A");
  const phone = escapeHtml(payload.registeredAgentPhone?.trim() || "N/A");
  const message = payload.opportunityDetails?.trim();
  const list = (items: string[] = []) => {
    const values = items.map(item => item.trim()).filter(Boolean).map(escapeHtml);
    return values.length ? values.join(" | ") : "None";
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>A renter specialist may assist with your rental search – BeforeListed</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; margin: 0; background-color: #f5f5f5;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #fff; padding: 24px;">
    ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
    <p>Hi ${firstName},</p>
    <p>Good news!</p>
    <p>Based on the preferences you selected when submitting your request on BeforeListed&trade;, including assistance with publicly listed apartments, your registered agent will be the renter specialist assisting with your rental search.</p>
    <p>This may include guidance throughout the search process, landlord and building screening, scheduling and coordinating tours, negotiations, and support through the rental process.</p>
    ${message ? `<p><strong>Message from the agent ${name}:</strong></p><p style="white-space: pre-line;">${escapeHtml(message)}</p>` : ""}
    <p><strong>Compatibility Misses:</strong> ${list(payload.matchSummary?.compatibilityMisses)}</p>
    <p><strong>Preferences Matches:</strong> ${list(payload.matchSummary?.preferenceMatches)}</p>
    <p>For your reference, the agent&rsquo;s information is:</p>
    <p>${name}, ${title} with ${brokerage}<br>Email: ${email}<br>Phone: ${phone}</p>
    <p>As a reminder, a broker fee is only payable if you successfully rent an apartment presented to you by the agent assisting with your request. The fee is paid only once and does not change based on the number of agents assisting you.</p>
    <p>If you have any questions, you may reply directly to this email. Your reply will be directed to your registered agent.</p>
    <p>Thank you,<br>BeforeListed&trade; Support</p>
    <div style="font-size: 12px; color: #999;">
      <p>&copy; ${new Date().getFullYear()} BeforeListed&trade;. All rights reserved.</p>
      ${footerLinks(brandColor)}
    </div>
  </div>
</body>
</html>`;
}

/**
 * Email template for renter when a non-registered agent finds an opportunity
 */
export function renterOpportunityFoundOtherAgentTemplate(
  renterName: string,
  requestScope?: "Upcoming" | "All Market" | "Upcoming (M)",
  matchedAgentFullName?: string,
  matchedAgentTitle?: string,
  matchedAgentBrokerageName?: string,
  matchedAgentEmail?: string,
  matchedAgentPhone?: string,
  matchedAgentDisclosureLink?: string | null,
  opportunityDetails?: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
  additionalOpportunity: boolean = false,
  matchSummary?: IMatchCompatibilitySummary,
  brokerFee?: string,
): string {
  const currentYear = new Date().getFullYear();
  const firstName = renterName?.trim().split(" ")[0] || renterName;
  const safeFirstName = escapeHtml(firstName);
  const safeMatchedAgentFullName = escapeHtml(
    matchedAgentFullName?.trim() || "N/A",
  );
  const safeMatchedAgentTitle = escapeHtml(
    matchedAgentTitle?.trim() || "Licensed Real Estate Agent",
  );
  const safeMatchedAgentBrokerageName = escapeHtml(
    matchedAgentBrokerageName?.trim() || "N/A",
  );
  const safeMatchedAgentEmail = escapeHtml(matchedAgentEmail?.trim() || "N/A");
  const safeMatchedAgentPhone = escapeHtml(matchedAgentPhone?.trim() || "N/A");
  const safeMatchedAgentDisclosureLink = escapeHtml(
    matchedAgentDisclosureLink?.trim() || "",
  );
  const safeOpportunityDetails = escapeHtml(opportunityDetails?.trim() || "");
  const isAllMarket = requestScope === "All Market";
  const disclosureLinkMarkup = safeMatchedAgentDisclosureLink
    ? `<a href="${safeMatchedAgentDisclosureLink}">Agent Disclosure</a>`
    : "Agent Disclosure";
  const allMarketOpportunityDetailsMarkup = safeOpportunityDetails
    ? `
            <div class="notification-box">
                <h2>Message from the agent ${safeMatchedAgentFullName}:</h2>
                <p>${safeOpportunityDetails}</p>
            </div>
`
    : "";
  const upcomingOpportunityDetailsMarkup = safeOpportunityDetails
    ? `
            <p class="agent-message-label">Message from the agent ${safeMatchedAgentFullName}:</p>
            <div class="agent-message-box">
                <p>${safeOpportunityDetails}</p>
            </div>
`
    : "";
  const additionalOpportunityDetailsMarkup = safeOpportunityDetails
    ? `
            <p class="agent-message-label">Message from the agent ${safeMatchedAgentFullName}:</p>
            <div class="agent-message-box">
                <p>${safeOpportunityDetails}</p>
            </div>
`
    : "";
  const matchSummaryMarkup = renderMatchCompatibilitySummary(matchSummary, brokerFee);
  // Direct Match does not supply apartment match context, so show only its
  // broker-fee label directly after any optional opportunity message.
  const directMatchBrokerFeeMarkup = matchSummary
    ? ""
    : renderBrokerFeeMarkup(brokerFee);
  const introMarkup = additionalOpportunity
    ? `<p>Based on the preferences you selected when submitting your request on BeforeListed&trade;, the additional agent may be able to assist with your request for another rental opportunities that may not yet be publicly advertised.</p>

${additionalOpportunityDetailsMarkup}
${directMatchBrokerFeeMarkup}
${matchSummaryMarkup}

            <p>For your reference, the additional agent&rsquo;s information is:</p>`
    : isAllMarket
      ? `<p>Based on the preferences you selected when submitting your request on BeforeListed&trade;, including assistance with publicly listed apartments, a renter specialist has been identified who may be able to assist with your rental search.</p>

            <p>This may include guidance throughout the search process, landlord and building screening, scheduling and coordinating tours, negotiations, and support through the rental process, subject to completion of required agency disclosures.</p>

${allMarketOpportunityDetailsMarkup}
${directMatchBrokerFeeMarkup}
${matchSummaryMarkup}

            <p>For your reference, the agent&apos;s information is:</p>`
      : `<p>Based on the preferences you selected when submitting your request on BeforeListed&trade;, an additional agent has been identified who may be able to assist with your request for rental opportunities that may not yet be publicly advertised.</p>

${upcomingOpportunityDetailsMarkup}
${directMatchBrokerFeeMarkup}
${matchSummaryMarkup}

            <p>For your reference, the additional agent&apos;s information is:</p>`;
  const disclosureMarkup = additionalOpportunity
    ? ""
    : `
            <p>Please sign the document using the link below:</p>

            <p>${disclosureLinkMarkup}</p>

            <p>In the meantime, you may just email reply all and confirm you received the disclosure, and the ${isAllMarket ? "renter specialist" : "assisting agent"} will reach out to you.</p>
`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Opportunity Found</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .notification-box {
            background-color: #f0f8fa;
            border-left: 4px solid ${brandColor};
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .notification-box h2 {
            margin: 0 0 10px 0;
            color: ${brandColor};
            font-size: 18px;
        }
        .agent-message-label {
            margin: 18px 0 8px 0;
            font-size: 16px;
            color: #333333;
        }
        .agent-message-box {
            border: 1px solid ${brandColor};
            background-color: #ffffff;
            padding: 12px;
            margin: 0 0 18px 0;
            min-height: 72px;
        }
        .agent-message-box p {
            margin: 0;
            white-space: pre-line;
        }
        .match-summary {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 12px 15px;
            margin: 20px 0;
        }
        .match-summary p {
            margin: 8px 0;
            font-size: 14px;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Opportunity Found</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>Good news!</p>

            ${introMarkup}

            <p>
              ${
                isAllMarket
                  ? `${safeMatchedAgentFullName}, ${safeMatchedAgentTitle} with ${safeMatchedAgentBrokerageName}`
                  : `${safeMatchedAgentFullName}, ${safeMatchedAgentTitle} with ${safeMatchedAgentBrokerageName}`
              }<br>
              Email: ${safeMatchedAgentEmail}<br>
              Phone: ${safeMatchedAgentPhone}
            </p>

${disclosureMarkup}

            <p>As a reminder, a broker fee is only payable if you successfully rent an apartment presented to you by the agent assisting with your request, The fee is paid only once and does not change based on the number of agents assisting you.</p>

            ${
              isAllMarket
                ? `<p>If you have any questions, you may reply directly to this email. Your reply will be directed to your registered agent.</p>`
                : `<p>If you have any questions, you may reply to this email. Your reply will be directed to your registered agent.</p>`
            }

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template acknowledging a non-registered agent match referral
 */
export function matchReferralAcknowledgmentToMatchingAgentTemplate(
  matchedAgentName: string,
  renterFullName: string,
  registeredAgentFullName: string,
  registeredAgentTitle: string,
  registeredAgentBrokerage: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
  referralAgreement?: {
    variant: "16A" | "16B" | "16C";
    facilitatorRegisteredLink?: string;
    registeredAgentLink?: string;
    facilitatorLink?: string;
  },
): string {
  const currentYear = new Date().getFullYear();
  const firstName = matchedAgentName?.trim().split(" ")[0] || matchedAgentName;
  const safeFirstName = escapeHtml(firstName || "Agent");
  const safeMatchedAgentFullName = escapeHtml(matchedAgentName || "N/A");
  const safeRenterFullName = escapeHtml(renterFullName || "N/A");
  const safeRegisteredAgentFullName = escapeHtml(
    registeredAgentFullName || "N/A",
  );
  const safeRegisteredAgentTitle = escapeHtml(registeredAgentTitle || "N/A");
  const safeRegisteredAgentBrokerage = escapeHtml(
    registeredAgentBrokerage || "N/A",
  );
  const safeFacilitatorRegisteredLink = escapeHtml(
    referralAgreement?.facilitatorRegisteredLink || "",
  );
  const safeRegisteredAgentLink = escapeHtml(
    referralAgreement?.registeredAgentLink || "",
  );
  const safeFacilitatorLink = escapeHtml(
    referralAgreement?.facilitatorLink || "",
  );
  const noActionText = referralAgreement
    ? "No action is required at this time, if and when a transaction proceeds, you will be responsible for completing and submitting the required Corcoran referral documentation in accordance with brokerage procedures."
    : "No action is required at this time. If and when a transaction proceeds, you will be responsible for completing and submitting the required Corcoran referral documentation in accordance with brokerage procedures.";
  const referralAgreementMarkup
    = referralAgreement?.variant === "16A"
      ? `
            <p>At closing, ${safeMatchedAgentFullName} is responsible for submitting the following referral agreement:</p>

            <p>Referral agreement (Facilitator &amp; Registered Agent). <a href="${safeFacilitatorRegisteredLink}">link</a></p>
`
      : referralAgreement?.variant === "16B"
        ? `
            <p>At closing, ${safeMatchedAgentFullName} is responsible for submitting the following referral agreements:</p>

            <p>&bull; Referral agreement (Registered Agent). <a href="${safeRegisteredAgentLink}">link</a><br>
            &bull; Referral agreement (Facilitator). <a href="${safeFacilitatorLink}">link</a></p>
`
        : referralAgreement?.variant === "16C"
          ? `
            <p>At closing, ${safeMatchedAgentFullName} is responsible for submitting the following referral agreement:</p>

            <p>Referral agreement (Registered Agent). <a href="${safeRegisteredAgentLink}">link</a></p>
`
          : "";

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Match Referral Acknowledgment</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .details p {
            margin: 8px 0;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Match Referral Acknowledgment</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>This email confirms a renter match facilitated through the BeforeListed service.</p>

            <div class="details">
                <p>Renter: ${safeRenterFullName}</p>
                <p>Registered Agent: ${safeRegisteredAgentFullName}, ${safeRegisteredAgentTitle} with ${safeRegisteredAgentBrokerage}</p>
                <p>Referral Facilitator: Tuval Mor, Licensed Real Estate Agent, The Corcoran Group</p>
            </div>

            <p>As outlined in the Agent Agreement, this match is recognized as a referral facilitated through BeforeListed.</p>

            <p>If a transaction results from this referral, any applicable referral fees payable to the registered agent and the facilitating agent will be documented and processed through Corcoran&rsquo;s standard referral procedures, in accordance with the agreed-upon percentages and subject to brokerage procedures.</p>

            <p>${noActionText}</p>
${referralAgreementMarkup}

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

export function ownerRepresentationMatchReferralAcknowledgmentTemplate(
  registeredAgentFirstName: string,
  renterFullName: string,
  requestId: string,
  registeredAgentFullName: string,
  registeredAgentTitle: string,
  registeredAgentBrokerage: string,
  matchedAgentFullName: string,
  matchedAgentTitle: string,
  matchedAgentBrokerage: string,
  matchedAgentEmail: string,
  matchedAgentPhoneNumber: string,
  opportunityDetails?: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
  requestRepresentedByTuvalMor: boolean = false,
  facilitatorReferralLink?: string,
  matchSummary?: IMatchCompatibilitySummary,
  additionalOpportunity: boolean = false,
): string {
  const currentYear = new Date().getFullYear();
  const safeRegisteredAgentFirstName = escapeHtml(
    registeredAgentFirstName || "Agent",
  );
  const safeRenterFullName = escapeHtml(renterFullName || "N/A");
  const safeRequestId = escapeHtml(requestId || "N/A");
  const safeRegisteredAgentFullName = escapeHtml(
    registeredAgentFullName || "N/A",
  );
  const safeRegisteredAgentTitle = escapeHtml(registeredAgentTitle || "N/A");
  const safeRegisteredAgentBrokerage = escapeHtml(
    registeredAgentBrokerage || "N/A",
  );
  const safeMatchedAgentFullName = escapeHtml(matchedAgentFullName || "N/A");
  const safeMatchedAgentTitle = escapeHtml(matchedAgentTitle || "N/A");
  const safeMatchedAgentBrokerage = escapeHtml(matchedAgentBrokerage || "N/A");
  const safeMatchedAgentEmail = escapeHtml(matchedAgentEmail || "N/A");
  const safeMatchedAgentPhoneNumber = escapeHtml(
    matchedAgentPhoneNumber || "N/A",
  );
  const safeOpportunityDetails = escapeHtml(opportunityDetails?.trim() || "");
  const safeFacilitatorReferralLink = escapeHtml(
    facilitatorReferralLink || "",
  );
  const opportunityDetailsMarkup = safeOpportunityDetails
    ? `
            <p class="agent-message-label">Message from the agent ${safeMatchedAgentFullName}:</p>
            <div class="agent-message-box">
                <p>${safeOpportunityDetails}</p>
            </div>
`
    : "";
  const matchSummaryMarkup = renderMatchCompatibilitySummary(matchSummary);
  const detailsMarkup = `
            <div class="details">
                <p>Renter: ${safeRenterFullName}</p>
                <p>Request ID: ${safeRequestId}</p>
                <p>Registered Agent: ${safeRegisteredAgentFullName}, ${safeRegisteredAgentTitle} with ${safeRegisteredAgentBrokerage}</p>
                <p>Referral Facilitator: Tuval Mor, Licensed Real Estate Salesperson, The Corcoran Group</p>
                <p>Matched Agent (Owner Representation):<br>${safeMatchedAgentFullName}, ${safeMatchedAgentTitle} with ${safeMatchedAgentBrokerage}</p>
                <p>Email: ${safeMatchedAgentEmail}</p>
                <p>Contact Number: ${safeMatchedAgentPhoneNumber}</p>
            </div>
`;
  const closingMarkup = requestRepresentedByTuvalMor
    ? `
            <p>You may wish to reach out to the matched agent directly to discuss the opportunity and explore next steps.</p>
`
    : `
            <p>You may wish to reach out to the matched agent directly to discuss the opportunity and explore next steps.</p>

            <p>Referral reminder:</p>

            <p>If you choose to assist this renter whether through or outside the website, and a transaction results, referral fees will apply as outlined in the BeforeListed&trade; Agent Agreement, subject to brokerage approval and payable only upon closing.</p>

            ${facilitatorReferralLink
              ? `<p>At closing, ${safeRegisteredAgentFullName} is responsible for submitting the following referral agreement:</p>

            <p>Referral agreement (Facilitator). <a href="${safeFacilitatorReferralLink}">link</a></p>`
              : ""}
`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Match Referral Acknowledgment</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .details p {
            margin: 8px 0;
        }
        .agent-message-label {
            margin: 18px 0 8px 0;
            font-size: 16px;
            color: #333333;
        }
        .agent-message-box {
            border: 1px solid ${brandColor};
            background-color: #ffffff;
            padding: 12px;
            margin: 0 0 18px 0;
            min-height: 72px;
        }
        .agent-message-box p {
            margin: 0;
            white-space: pre-line;
        }
        .match-summary {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 12px 15px;
            margin: 20px 0;
        }
        .match-summary p {
            margin: 8px 0;
            font-size: 14px;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>${additionalOpportunity ? "Additional Owner Opportunity Found" : "Match Referral Acknowledgment"}</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeRegisteredAgentFirstName},
            </div>

            <p>${additionalOpportunity
              ? `An agent who has already been matched to your renter's request has identified an additional apartment opportunity and has indicated that they intend to represent the owner in this transaction.`
              : `An agent has identified a potential apartment match for your renter and has indicated that they intend to represent the owner in this transaction.`}</p>

${opportunityDetailsMarkup}
${matchSummaryMarkup}

            <p>This email confirms that a renter request you registered has been matched through the BeforeListed&trade; service.</p>

${detailsMarkup}
${closingMarkup}

            <p>If you have any questions, you may reply directly to this email.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for agent when a renter request is closed
 */
export function renterRequestClosedAgentAlertTemplate(
  agentName: string,
  renterFullName: string,
  renterEmail: string,
  renterPhoneNumber: string,
  requestId: string,
  reason: string,
  closedAt: string,
  marketScope: string,
  minPrice: string,
  maxPrice: string,
  earliestDate: string,
  latestDate: string,
  bedrooms: string,
  bathrooms: string,
  location: string,
  features: string,
  preferencesByOrder: string,
  submittedAt: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const firstName = agentName?.trim().split(" ")[0] || agentName;
  const safeFirstName = escapeHtml(firstName || "Agent");
  const safeRenterFullName = escapeHtml(renterFullName || "N/A");
  const safeRenterEmail = escapeHtml(renterEmail || "N/A");
  const safeRenterPhoneNumber = escapeHtml(renterPhoneNumber || "N/A");
  const safeRequestId = escapeHtml(requestId || "N/A");
  const safeReason = escapeHtml(reason || "N/A");
  const safeClosedAt = escapeHtml(closedAt || "N/A");
  const safeMarketScope = escapeHtml(marketScope || "N/A");
  const safeMinPrice = escapeHtml(minPrice || "N/A");
  const safeMaxPrice = escapeHtml(maxPrice || "N/A");
  const safeEarliestDate = escapeHtml(earliestDate || "N/A");
  const safeLatestDate = escapeHtml(latestDate || "N/A");
  const safeBedrooms = escapeHtml(bedrooms || "N/A");
  const safeBathrooms = escapeHtml(bathrooms || "N/A");
  const safeLocation = escapeHtml(location || "N/A");
  const safeFeatures = escapeHtml(features || "N/A");
  const safePreferencesByOrder = escapeHtml(preferencesByOrder || "N/A");
  const safeSubmittedAt = escapeHtml(submittedAt || "N/A");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Renter Request Closed</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .details p {
            margin: 8px 0;
            font-size: 14px;
        }
        .details strong {
            color: ${brandColor};
            display: inline-block;
            min-width: 120px;
        }
        .section-title {
            color: ${brandColor};
            font-size: 16px;
            font-weight: 700;
            margin: 24px 0 10px 0;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Renter Request Closed</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>A renter intake request associated with you has been closed on BeforeListed&trade;.</p>

            <div class="section-title">Renter contact information:</div>
            <div class="details">
                <p>
                    <strong>Name:</strong><br>
                    ${safeRenterFullName}
                </p>
                <p>
                    <strong>Email:</strong><br>
                    ${safeRenterEmail}
                </p>
                <p>
                    <strong>Phone:</strong><br>
                    ${safeRenterPhoneNumber}
                </p>
            </div>

            <div class="section-title">Request details:</div>
            <div class="details">
                <p><strong>Request ID:</strong><br>${safeRequestId}</p>
                <p><strong style="color: #000000;">Reason: ${safeReason}</strong></p>
                <p><strong style="color: #000000;">Date Closed: ${safeClosedAt}</strong></p>
                <p><strong>Market Scope:</strong><br>${safeMarketScope}</p>
                <p><strong>Budget:</strong><br>${safeMinPrice} - ${safeMaxPrice}</p>
                <p><strong>Move Date:</strong><br>${safeEarliestDate} - ${safeLatestDate}</p>
                <p><strong>Bedrooms:</strong><br>${safeBedrooms}</p>
                <p><strong>Bathrooms:</strong><br>${safeBathrooms}</p>
                <p><strong>Location:</strong><br>${safeLocation}</p>
                <p><strong>Features:</strong><br>${safeFeatures}</p>
                <p><strong>Preferences By Order:</strong><br>${safePreferencesByOrder}</p>
                <p><strong>Submitted:</strong><br>${safeSubmittedAt}</p>
            </div>

            <p>No further outreach is required for this request.</p>

            <p>If you believe this request was closed in error or have any questions, please contact BeforeListed&trade; Support or reply to this email.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for renter when their request is closed
 */
export function renterRequestClosedRenterNotificationTemplate(
  renterFirstName: string,
  requestId: string,
  reason: string,
  closedAt: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const safeFirstName = escapeHtml(renterFirstName || "Renter");
  const safeRequestId = escapeHtml(requestId || "N/A");
  const safeReason = escapeHtml(reason || "N/A");
  const safeClosedAt = escapeHtml(closedAt || "N/A");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Your request has been closed</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .details p {
            margin: 8px 0;
            font-size: 14px;
        }
        .details strong {
            color: ${brandColor};
            display: inline-block;
            min-width: 150px;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Your Request Has Been Closed</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>This email is to inform you that your BeforeListed&trade; renter request has been closed.</p>

            <p><strong>Request details:</strong></p>

            <div class="details">
                <p>
                    <strong>Request ID:</strong><br>
                    ${safeRequestId}
                </p>
                <p>
                    <strong>Reason for closure:</strong><br>
                    ${safeReason}
                </p>
                <p>
                    <strong>Date closed:</strong><br>
                    ${safeClosedAt}
                </p>
            </div>

            <p>This request is no longer active, and any assisting agent(s) have been notified. If you believe this request was closed in error or if you have any questions, please contact our support team.</p>

            <p>If you are still searching for an apartment, you are welcome to submit a new request at any time.</p>

            <p>Thank you for using BeforeListed.</p>

            <p>Best regards,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for agents when a renter updates a request
 */
export function renterRequestUpdatedNotificationTemplate(
  agentName: string,
  requestId: string,
  renterName: string,
  updatedFields: string[],
  updatedFieldValues: string[],
  updatedAt: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const firstName = agentName?.trim().split(" ")[0] || agentName;
  const safeFirstName = escapeHtml(firstName);
  const safeRequestId = escapeHtml(requestId || "N/A");
  const safeRenterName = escapeHtml(renterName || "N/A");
  const safeUpdatedFields = updatedFields.map(field => escapeHtml(field));
  const safeUpdatedFieldValues = updatedFieldValues.map(value =>
    escapeHtml(value && value !== "Not specified" ? value : "None"),
  );
  const updatedFieldsHtml = safeUpdatedFields
    .map((field, index) => {
      const value = safeUpdatedFieldValues[index] || "Updated";
      return `<p><strong>Updated ${field}:</strong><br>${value}</p>`;
    })
    .join("");
  const safeUpdatedAt = escapeHtml(updatedAt || "N/A");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Request details updated | BeforeListed&trade;</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .details p {
            margin: 8px 0;
            font-size: 14px;
        }
        .details strong {
            color: ${brandColor};
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Request details updated</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>A renter request associated with you has been updated.</p>

            <div class="details">
                <p><strong>Request ID:</strong><br>${safeRequestId}</p>
                <p><strong>Renter name:</strong><br>${safeRenterName}</p>
                ${updatedFieldsHtml}
                <p><strong>Updated on:</strong><br>${safeUpdatedAt}</p>
            </div>

            <p>Please review the updated request details in the Agent Dashboard before continuing outreach.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template #4B — Renter Updates Request (admin scope update).
 *
 * Sent to the renter as the primary recipient with the registered agent
 * and matched agents on CC. Used when an admin (not the renter) updates
 * a pre-market request's market scope, so the renter is notified of the
 * change.
 */
export function renterRequestUpdatedByAdminTemplate(
  renterFirstName: string,
  renterFullName: string,
  requestId: string,
  updatedFields: string[],
  updatedFieldValues: string[],
  updatedAt: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const safeFirstName = escapeHtml(renterFirstName?.trim() || "there");
  const safeRenterFullName = escapeHtml(renterFullName || "N/A");
  const safeRequestId = escapeHtml(requestId || "N/A");
  const safeUpdatedFields = updatedFields.map(field => escapeHtml(field));
  const safeUpdatedFieldValues = updatedFieldValues.map(value =>
    escapeHtml(value && value !== "Not specified" ? value : "None"),
  );
  const updatedFieldsHtml = safeUpdatedFields
    .map((field, index) => {
      const value = safeUpdatedFieldValues[index] || "Updated";
      return `<p><strong>${field}:</strong><br>${value}</p>`;
    })
    .join("");
  const safeUpdatedAt = escapeHtml(updatedAt || "N/A");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Renter request updated | BeforeListed&trade;</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .greeting {
            margin-bottom: 20px;
            font-size: 16px;
        }
        .details {
            background-color: #fafafa;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .details p {
            margin: 8px 0;
            font-size: 14px;
        }
        .details strong {
            color: ${brandColor};
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Renter request updated</h1>
        </div>

        <div class="content">
            <div class="greeting">
                Hi ${safeFirstName},
            </div>

            <p>A renter request associated with you has been updated by BeforeListed Admin.</p>

            <div class="details">
                <p><strong>Request ID:</strong><br>${safeRequestId}</p>
                <p><strong>Renter name:</strong><br>${safeRenterFullName}</p>
                ${updatedFieldsHtml}
                <p><strong>Updated on:</strong><br>${safeUpdatedAt}</p>
            </div>

            <p>You may review the updated request details at your renter dashboard.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

/**
 * Email template for non-registered agents when a request is shared publicly
 */
export function nonRegisteredAgentSharedRequestNotificationTemplate(
  agentName: string,
  renterFirstName: string,
  requestId: string,
  marketScope: string,
  minPrice: string,
  maxPrice: string,
  earliestDate: string,
  latestDate: string,
  bedrooms: string,
  bathrooms: string,
  location: string,
  features: string,
  preferencesByOrder: string,
  submittedAt: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  return nonRegisteredAgentRequestSubmissionNotificationTemplate(
    agentName,
    renterFirstName,
    requestId,
    marketScope,
    minPrice,
    maxPrice,
    earliestDate,
    latestDate,
    bedrooms,
    bathrooms,
    location,
    features,
    preferencesByOrder,
    submittedAt,
    logoUrl,
    brandColor,
  );
}

export function nonRegisteredAgentRequestSubmissionNotificationTemplate(
  agentName: string,
  renterFirstName: string,
  requestId: string,
  marketScope: string,
  minPrice: string,
  maxPrice: string,
  earliestDate: string,
  latestDate: string,
  bedrooms: string,
  bathrooms: string,
  location: string,
  features: string,
  preferencesByOrder: string,
  submittedAt: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const dashboardLink = emailSiteUrl("/agent/dashboard");
  const firstName = agentName?.trim().split(" ")[0] || agentName;
  const safeFirstName = escapeHtml(firstName || "there");
  const safeRenterFirstName = escapeHtml(renterFirstName || "Renter");
  const safeRequestId = escapeHtml(requestId || "N/A");
  const safeMarketScope = escapeHtml(marketScope || "N/A");
  const safeMinPrice = escapeHtml(minPrice || "N/A");
  const safeMaxPrice = escapeHtml(maxPrice || "N/A");
  const safeEarliestDate = escapeHtml(earliestDate || "N/A");
  const safeLatestDate = escapeHtml(latestDate || "N/A");
  const safeBedrooms = escapeHtml(bedrooms || "N/A");
  const safeBathrooms = escapeHtml(bathrooms || "N/A");
  const safeLocation = escapeHtml(location || "N/A");
  const safeFeatures = escapeHtml(features || "Not specified");
  const safePreferencesByOrder = escapeHtml(
    limitPreferencesByOrder(preferencesByOrder),
  );
  const safeSubmittedAt = escapeHtml(submittedAt || "N/A");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Shared Request Notification | BeforeListed&trade;</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 640px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 15px;
        }
        .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .details {
            background-color: #fafafa;
            padding: 16px;
            border-radius: 6px;
            border-left: 4px solid ${brandColor};
            margin: 20px 0;
        }
        .details p {
            margin: 10px 0;
            font-size: 14px;
        }
        .details strong {
            color: ${brandColor};
        }
        .cta-wrap {
            text-align: center;
            margin: 20px 0;
        }
        .cta-button {
            display: inline-block;
            background: ${brandColor};
            color: #ffffff !important;
            text-decoration: none;
            font-weight: 600;
            padding: 12px 24px;
            border-radius: 6px;
        }
        .referral-note-title {
            font-weight: 600;
            margin: 20px 0 10px 0;
            color: #777;
        }
        .referral-note-text {
            color: #777;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
        .footer a {
            color: ${brandColor};
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>Shared Request Notification</h1>
        </div>

        <div class="content">
            <p>Hi ${safeFirstName},</p>

            <p>A fellow agent just shared a renter request with you.</p>

            <p>The agent has confirmed that the renter is registered, has completed the fee disclosure, and is willing to pay a broker fee to the assisting agent.</p>

            <p>View their request below and click Match on your BeforeListed&trade; dashboard if you can help.</p>

            <div class="details">
                <p><strong>${safeRenterFirstName} Request details:</strong></p>
                <p><strong>Request ID:</strong><br>${safeRequestId}</p>
                <p><strong>Market Scope:</strong><br>${safeMarketScope}</p>
                <p><strong>Budget:</strong><br>${safeMinPrice} - ${safeMaxPrice}</p>
                <p><strong>Move Date:</strong><br>${safeEarliestDate} - ${safeLatestDate}</p>
                <p><strong>Bedrooms:</strong><br>${safeBedrooms}</p>
                <p><strong>Bathrooms:</strong><br>${safeBathrooms}</p>
                <p><strong>Location:</strong><br>${safeLocation}</p>
                <p><strong>Features:</strong><br>${safeFeatures}</p>
                <p><strong>Preferences By Order:</strong><br>${safePreferencesByOrder}</p>
                <p><strong>Submitted:</strong><br>${safeSubmittedAt}</p>
            </div>

            <p>You may review full request details in the BeforeListed&trade; Agent dashboard.</p>

            <div class="cta-wrap">
                <a href="${dashboardLink}" class="cta-button">Go to Agent Dashboard</a>
            </div>

            <div class="referral-note-title">Referral reminder:</div>
            <p class="referral-note-text">If you choose to assist this renter whether through or outside the website, and a transaction results, referral fees will apply as outlined in the BeforeListed&trade; Agent Agreement, subject to brokerage approval and payable only upon closing.</p>

            <p>Thank you,</p>
            <p><strong>BeforeListed&trade; Support</strong></p>
        </div>

        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

export function agentRegistrationVerifiedAdminTemplate(
  agentFirstName: string,
  agentLastName: string,
  agentTitle: string,
  agentBrokerage: string,
  agentEmail: string,
  agentPhoneNumber: string,
  registrationDate: string,
  agentRegistrationLink: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const displayName = [agentFirstName, agentLastName].filter(Boolean).join(" ");
  const safeDisplayName = escapeHtml(displayName || "N/A");
  const safeAgentTitle = escapeHtml(agentTitle || "N/A");
  const safeAgentBrokerage = escapeHtml(agentBrokerage || "N/A");
  const safeAgentEmail = escapeHtml(agentEmail || "N/A");
  const safeAgentPhoneNumber = escapeHtml(agentPhoneNumber || "N/A");
  const safeRegistrationDate = escapeHtml(registrationDate || "N/A");
  const safeRegistrationLinkValue = (agentRegistrationLink || "").trim();
  const safeRegistrationLink = safeRegistrationLinkValue
    ? escapeHtml(safeRegistrationLinkValue)
    : "N/A";
  const hasValidRegistrationLink
    = safeRegistrationLinkValue.length > 0
      && /^https?:\/\//i.test(safeRegistrationLinkValue);
  const registrationLinkMarkup
    = hasValidRegistrationLink && safeRegistrationLink !== "N/A"
      ? `<a href="${safeRegistrationLink}">${safeRegistrationLink}</a>`
      : safeRegistrationLink;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Agent Registration Verified - Admin Notification</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 700px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 24px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 12px;
        }
        .header h1 {
            margin: 0;
            font-size: 22px;
            font-weight: 600;
        }
        .content {
            padding: 24px 20px;
        }
        .greeting {
            font-size: 16px;
            margin-bottom: 12px;
        }
        .section {
            margin-bottom: 20px;
        }
        .section h2 {
            font-size: 16px;
            color: ${brandColor};
            margin: 0 0 10px 0;
            border-bottom: 2px solid ${brandColor};
            padding-bottom: 8px;
        }
        .details-table {
            width: 100%;
            border-collapse: collapse;
        }
        .details-table tr {
            border-bottom: 1px solid #eee;
        }
        .details-table td {
            padding: 10px 0;
            vertical-align: top;
        }
        .details-table td:first-child {
            width: 160px;
            font-weight: 600;
            color: ${brandColor};
        }
        .action-box {
            background-color: #fff3cd;
            border-left: 4px solid #ffc107;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
        }
        .action-title {
            font-weight: 600;
            margin-bottom: 8px;
        }
        .info-list {
            margin: 10px 0 0 18px;
            padding: 0;
            color: #555;
        }
        .info-list li {
            margin: 8px 0;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 16px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>BeforeListed&trade; - Agent Verification</h1>
        </div>
        <div class="content">
            <div class="greeting">Hi Tuval,</div>
            <p>A new agent has successfully completed registration and email verification on BeforeListed.</p>

            <div class="section">
                <h2>Agent Details</h2>
                <table class="details-table">
                    <tr>
                        <td>Name</td>
                        <td>${safeDisplayName}</td>
                    </tr>
                    <tr>
                        <td>Title</td>
                        <td>${safeAgentTitle}</td>
                    </tr>
                    <tr>
                        <td>Brokerage</td>
                        <td>${safeAgentBrokerage}</td>
                    </tr>
                    <tr>
                        <td>Email</td>
                        <td><a href="mailto:${safeAgentEmail}">${safeAgentEmail}</a></td>
                    </tr>
                    <tr>
                        <td>Phone number</td>
                        <td>${safeAgentPhoneNumber}</td>
                    </tr>
                    <tr>
                        <td>Registration date</td>
                        <td>${safeRegistrationDate}</td>
                    </tr>
                    <tr>
                        <td>Agent Registration Link</td>
                        <td>${registrationLinkMarkup}</td>
                    </tr>
                </table>
            </div>

            <div class="action-box">
                <div class="action-title">Action required:</div>
                <div>Please review and activate the agent profile in the admin dashboard. You may also generate a QR code linked to the agent&apos;s registration link, if applicable.</div>
            </div>

            <ul class="info-list">
                <li>Once activated, the agent will be able to log in to the agent dashboard.</li>
                <li>Once Grant Access is enabled, the agent will be able to submit matches for renter requests where they have identified an opportunity that aligns with the renter&apos;s criteria.</li>
                <li>Until activation and Grant Access are completed, the agent will not have access to renter requests or matching functionality.</li>
            </ul>

            <p>If you have any questions or need assistance, please review the admin dashboard or reply to this email.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>
        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

export function renterRegistrationVerifiedAdminTemplate(
  renterName: string,
  renterPhone: string,
  renterEmail: string,
  registrationDate: string,
  registeredAgentName: string,
  registeredAgentBrokerage: string,
  purchaseTimeline?: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const safeRenterName = renterName || "N/A";
  const safeRenterPhone = renterPhone || "N/A";
  const safeRenterEmail = renterEmail || "N/A";
  const safeRegistrationDate = registrationDate || "N/A";
  const safeRegisteredAgentName = registeredAgentName || "N/A";
  const safeRegisteredAgentBrokerage = registeredAgentBrokerage || "N/A";
  const buyerInterestRow = purchaseTimeline
    ? `<tr><td>Buyer interest: </td><td> Renter indicated intent to buy and interest in upcoming sales</td></tr><tr><td> Purchase Timeline: </td><td> ${escapeHtml(purchaseTimeline)}</td></tr>`
    : `<tr><td>Buyer interest: </td><td> None</td></tr>`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Renter Registration Verified - Admin Notification</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 700px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 24px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 12px;
        }
        .header h1 {
            margin: 0;
            font-size: 22px;
            font-weight: 600;
        }
        .content {
            padding: 24px 20px;
        }
        .greeting {
            font-size: 16px;
            margin-bottom: 12px;
        }
        .section {
            margin-bottom: 20px;
        }
        .section h2 {
            font-size: 16px;
            color: ${brandColor};
            margin: 0 0 10px 0;
            border-bottom: 2px solid ${brandColor};
            padding-bottom: 8px;
        }
        .details-table {
            width: 100%;
            border-collapse: collapse;
        }
        .details-table tr {
            border-bottom: 1px solid #eee;
        }
        .details-table td {
            padding: 10px 0;
            vertical-align: top;
        }
        .details-table td:first-child {
            width: 160px;
            font-weight: 600;
            color: ${brandColor};
        }
        .footer {
            background-color: #f9f9f9;
            padding: 16px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>BeforeListed&trade; - Renter Verification</h1>
        </div>
        <div class="content">
            <div class="greeting">Hi,</div>
            <p>A new renter has successfully completed registration and email verification on BeforeListed.</p>

            <div class="section">
                <h2>Renter details:</h2>
                <table class="details-table">
                    <tr>
                        <td>Name</td>
                        <td>${safeRenterName}</td>
                    </tr>
                    <tr>
                        <td>Phone</td>
                        <td>${safeRenterPhone}</td>
                    </tr>
                    <tr>
                        <td>Email</td>
                        <td><a href="mailto:${safeRenterEmail}">${safeRenterEmail}</a></td>
                    </tr>
                    <tr>
                        <td>Registration Date</td>
                        <td>${safeRegistrationDate}</td>
                    </tr>
                    <tr>
                        <td>Registered Agent</td>
                        <td>${safeRegisteredAgentName}, ${safeRegisteredAgentBrokerage}</td>
                    </tr>
                    ${buyerInterestRow}
                </table>
            </div>

            <p>The renter is now active in the system and may submit a request.</p>

            <p>Thank you,<br><strong>BeforeListed&trade; Support</strong></p>
        </div>
        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

export function adminContactRequestTemplate(
  senderEmail: string,
  subject: string,
  message: string,
  receivedAt: string,
  ipAddress?: string,
  userAgent?: string,
  logoUrl?: string,
  brandColor: string = "#1890FF",
): string {
  const currentYear = new Date().getFullYear();
  const safeEmail = escapeHtml(senderEmail);
  const safeSubject = escapeHtml(subject);
  const safeMessage = escapeHtml(message).replace(/\r?\n/g, "<br>");
  const safeIp = ipAddress ? escapeHtml(ipAddress) : "";
  const safeUserAgent = userAgent ? escapeHtml(userAgent) : "";

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>New Contact Message</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            font-size: 16px;
        }
        .container {
            max-width: 700px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: ${brandColor};
            color: #ffffff;
            padding: 24px 20px;
            text-align: center;
        }
        .logo {
            max-width: 150px;
            height: auto;
            margin-bottom: 12px;
        }
        .header h1 {
            margin: 0;
            font-size: 22px;
            font-weight: 600;
        }
        .content {
            padding: 24px 20px;
        }
        .section {
            margin-bottom: 20px;
        }
        .section h2 {
            font-size: 16px;
            color: ${brandColor};
            margin: 0 0 10px 0;
            border-bottom: 2px solid ${brandColor};
            padding-bottom: 8px;
        }
        .details-table {
            width: 100%;
            border-collapse: collapse;
        }
        .details-table tr {
            border-bottom: 1px solid #eee;
        }
        .details-table td {
            padding: 10px 0;
            vertical-align: top;
        }
        .details-table td:first-child {
            width: 140px;
            font-weight: 600;
            color: ${brandColor};
        }
        .message-box {
            background-color: #fafafa;
            padding: 16px;
            border-radius: 6px;
            border: 1px solid #eee;
        }
        .footer {
            background-color: #f9f9f9;
            padding: 16px;
            text-align: center;
            font-size: 12px;
            color: #999;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            ${renderEmailLogo(logoUrl, { alt: "BeforeListed" })}
            <h1>New Contact Message</h1>
        </div>
        <div class="content">
            <div class="section">
                <h2>Sender Details</h2>
                <table class="details-table">
                    <tr>
                        <td>Email</td>
                        <td><a href="mailto:${safeEmail}">${safeEmail}</a></td>
                    </tr>
                    <tr>
                        <td>Subject</td>
                        <td>${safeSubject}</td>
                    </tr>
                    <tr>
                        <td>Received</td>
                        <td>${escapeHtml(receivedAt)}</td>
                    </tr>
                </table>
            </div>

            <div class="section">
                <h2>Message</h2>
                <div class="message-box">${safeMessage}</div>
            </div>

            <div class="section">
                <h2>Request Metadata</h2>
                <table class="details-table">
                    <tr>
                        <td>IP Address</td>
                        <td>${safeIp || "N/A"}</td>
                    </tr>
                    <tr>
                        <td>User Agent</td>
                        <td>${safeUserAgent || "N/A"}</td>
                    </tr>
                </table>
            </div>
        </div>
        <div class="footer">
            <p style="margin: 0;">&copy; ${currentYear} BeforeListed&trade;. All rights reserved.</p>
            ${footerLinks(brandColor)}
        </div>
    </div>
</body>
</html>
  `;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "\"":
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

function limitPreferencesByOrder(
  preferencesByOrder: string,
  limit: number = 4,
  fallback: string = "Not specified",
): string {
  const value = preferencesByOrder?.trim();

  if (!value) {
    return fallback;
  }

  const preferences = value
    .split(/\s*,\s*|\r?\n/)
    .map(preference => preference.trim())
    .filter(Boolean);

  if (preferences.length === 0) {
    return fallback;
  }

  return preferences.slice(0, limit).join(", ");
}
