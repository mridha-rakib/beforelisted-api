import { emailConfig } from "@/config/email.config";
import { createMarketingUnsubscribeLink } from "@/modules/renter/marketing-unsubscribe";
import { RenterModel } from "@/modules/renter/renter.model";

import type { MarketingDeliveryResult } from "./marketing-delivery-result.js";

import { createEmailTransporter } from "./email.transporter.js";
import { marketingDeliveryResult } from "./marketing-delivery-result.js";
import { marketingUnsubscribeHeaders } from "./marketing-unsubscribe-headers.js";

function requireSupportedUnsubscribeIntegration(): void {
  throw new Error("Marketing delivery is disabled pending unsubscribe integration");
}

/** Foundation for later marketing templates; this module schedules no mail. */
export async function sendMarketingEmail(renterId: string, content: { subject: string; html: string; text?: string; singleAttempt?: boolean }, beforeAttempt?: () => Promise<boolean>): Promise<MarketingDeliveryResult> {
  // Postmark adds its own footer unless custom unsubscribe management is
  // approved; prepared self-managed one-click headers do not establish approval.
  // Keep delivery disabled until the provider configuration is reconciled.
  const stream = process.env.POSTMARK_MARKETING_STREAM;
  if (!stream || stream === "outbound" || stream === emailConfig.postmark.messageStream)
    throw new Error("Marketing message stream is not safely configured");

  const renter = await RenterModel.findOne({ _id: renterId, isDeleted: false }).lean();
  if (!renter || (renter.marketing_emails !== undefined && renter.marketing_emails !== "Active"))
    return { outcome: "suppressed" };

  const unsubscribeUrl = createMarketingUnsubscribeLink(renterId);
  const link = unsubscribeUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const footer = `<div style="color:#777;font-size:12px">BeforeListed, 418 Broadway, Ste R, Albany, NY 12207 · <a href="${link}">Unsubscribe</a></div>`;
  const html = /<\/body\s*>/i.test(content.html)
    ? content.html.replace(/<\/body\s*>/i, `${footer}</body>`)
    : `${content.html}${footer}`;
  const bodyText = content.text ?? content.html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim();
  const text = `${bodyText}\n\nBeforeListed, 418 Broadway, Ste R, Albany, NY 12207\nUnsubscribe: ${unsubscribeUrl}`;
  requireSupportedUnsubscribeIntegration();
  const transporter = createEmailTransporter({
    ...emailConfig,
    // An uncertain marketing submission must never be retried automatically.
    maxRetries: 1,
    postmark: { ...emailConfig.postmark, messageStream: stream },
  });
  const result = await transporter.send({ to: renter.email, subject: content.subject, html, text, headers: marketingUnsubscribeHeaders(renterId) }, async () => {
    const current = await RenterModel.findOne({ _id: renterId, isDeleted: false }).lean();
    return Boolean(current && current.email === renter.email
      && (current.marketing_emails === undefined || current.marketing_emails === "Active")
      && (!beforeAttempt || await beforeAttempt()));
  });
  return marketingDeliveryResult(result);
}
