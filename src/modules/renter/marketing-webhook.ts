import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { RenterModel } from "./renter.model.js";

const eventSchema = z.object({
  RecordType: z.literal("SubscriptionChange"),
  MessageStream: z.string().min(1),
  ChangedAt: z.iso.datetime({ offset: true }),
  Recipient: z.email(),
  Origin: z.string(),
  SuppressSending: z.boolean(),
  SuppressionReason: z.string().nullable(),
});

export function validMarketingWebhookAuth(header: string | undefined): boolean {
  const username = process.env.POSTMARK_MARKETING_WEBHOOK_USERNAME;
  const password = process.env.POSTMARK_MARKETING_WEBHOOK_PASSWORD;
  if (!username || !password || password.length < 32 || !header?.startsWith("Basic "))
    return false;
  const expected = Buffer.from(`${username}:${password}`).toString("base64");
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(header.slice(6)), hash(expected));
}

export async function processMarketingSubscriptionChange(input: unknown): Promise<void> {
  const stream = process.env.POSTMARK_MARKETING_STREAM;
  if (!stream || stream === process.env.POSTMARK_MESSAGE_STREAM || stream === "outbound")
    throw new Error("Marketing message stream is not safely configured");
  const event = eventSchema.parse(input);
  if (event.MessageStream !== stream)
    throw new Error("Unexpected message stream");
  if (!event.SuppressSending
    || !(event.SuppressionReason === "SpamComplaint"
      || (event.SuppressionReason === "ManualSuppression" && event.Origin === "Recipient"))) {
    return;
  }

  const recipients = await RenterModel.find({ email: event.Recipient.trim().toLowerCase(), isDeleted: false })
    .select({ _id: 1 })
    .limit(2)
    .lean();
  if (recipients.length !== 1)
    throw new Error("Marketing webhook recipient cannot be resolved uniquely");
  await RenterModel.updateOne(
    { _id: recipients[0]._id, isDeleted: false, $nor: [{ marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter" }] },
    { $set: { marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter", marketing_unsubscribed_date: new Date(event.ChangedAt) } },
  );
}
