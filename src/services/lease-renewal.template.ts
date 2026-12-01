import { emailSiteUrl } from "@/services/email-branding";

export const LEASE_RENEWAL_SUBJECT = "Not renewing? Inventory is tight. Put in your BeforeListed request today";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]!);
}

/** Footer and unsubscribe are appended by the marketing sender. */
export function leaseRenewalTemplate(renterFirstName: string, registeredAgentName: string): { subject: string; html: string; text: string; singleAttempt: true } {
  const firstName = renterFirstName.trim();
  const agentName = registeredAgentName.trim();
  if (!firstName || !agentName)
    throw new Error("Lease-renewal renter and registered agent names are required");

  const safeFirstName = escapeHtml(firstName);
  const safeAgentName = escapeHtml(agentName);
  const path = "/Request-Submlsslon-Page";
  const buttonUrl = emailSiteUrl(`/signin?redirect=${encodeURIComponent(path)}`);
  const safeButtonUrl = escapeHtml(buttonUrl);
  const preview = `See upcoming rentals with ${agentName} before they hit the market.`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:20px;font-family:Arial,sans-serif;line-height:1.5;color:#222">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preview)}</span>
<div style="max-width:600px;margin:0 auto">
<p>Hi ${safeFirstName},</p>
<p>Time flies! Your lease may be coming up for renewal soon. Whether you’re thinking about a bigger place, a new neighborhood, or just a better deal, we’d love to help you find your next home before it hits the market.</p>
<p><strong>Start early with ${safeAgentName}</strong></p>
<p>The earlier you submit a request, the better your chances of seeing upcoming rentals first. Just tell us what you’re looking for, and ${safeAgentName} will get to work. When you submit your request, check the option to share it, and other BeforeListed agents can help too, expanding your reach.</p>
<p><strong>We’ve added a lot since you registered</strong></p>
<ul><li><strong>More agents on your side.</strong> More agents are now on BeforeListed. When you share your request, they can reach out to owners for you. More agents looking for you means a better chance of seeing more upcoming apartments.</li>
<li><strong>Upcoming sales.</strong> Thinking about buying instead? Check the box on your request and pick a timeline. We’ll let you know about upcoming sales that match what you want before they’re public.</li>
<li><strong>More moving discounts.</strong> Save on moving companies, internet and TV, and more, all in your dashboard. These discounts are just for our BeforeListed community. Make your move more affordable.</li></ul>
<p><strong>Want help with the whole market?</strong></p>
<p>From setting up tours and spotting bad listings to helping with your application, our experienced rental specialists, with a proven track record, can help you from start to finish. Just choose the rental specialist option when you submit your request.</p>
<p><a href="${safeButtonUrl}" style="display:inline-block;background:#1890FF;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px">Put In My BeforeListed Request</a></p>
<p>If you’re staying put this year, that’s great too. Your account will be here whenever you’re ready.</p>
<p>Looking forward to helping you secure your next home,<br>The BeforeListed Team</p>
</div></body></html>`;
  const text = `Hi ${firstName},\n\nTime flies! Your lease may be coming up for renewal soon. Whether you’re thinking about a bigger place, a new neighborhood, or just a better deal, we’d love to help you find your next home before it hits the market.\n\nStart early with ${agentName}\n\nThe earlier you submit a request, the better your chances of seeing upcoming rentals first. Just tell us what you’re looking for, and ${agentName} will get to work. When you submit your request, check the option to share it, and other BeforeListed agents can help too, expanding your reach.\n\nWe’ve added a lot since you registered\n\n- More agents on your side. More agents are now on BeforeListed. When you share your request, they can reach out to owners for you. More agents looking for you means a better chance of seeing more upcoming apartments.\n- Upcoming sales. Thinking about buying instead? Check the box on your request and pick a timeline. We’ll let you know about upcoming sales that match what you want before they’re public.\n- More moving discounts. Save on moving companies, internet and TV, and more, all in your dashboard. These discounts are just for our BeforeListed community. Make your move more affordable.\n\nWant help with the whole market? From setting up tours and spotting bad listings to helping with your application, our experienced rental specialists, with a proven track record, can help you from start to finish. Just choose the rental specialist option when you submit your request.\n\nPut In My BeforeListed Request: ${buttonUrl}\n\nIf you’re staying put this year, that’s great too. Your account will be here whenever you’re ready.\n\nLooking forward to helping you secure your next home,\nThe BeforeListed Team`;
  return { subject: LEASE_RENEWAL_SUBJECT, html, text, singleAttempt: true };
}
