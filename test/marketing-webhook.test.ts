import express from "express";
import { Types } from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { processMarketingSubscriptionChange, validMarketingWebhookAuth } from "../src/modules/renter/marketing-webhook.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";
import renterRoutes from "../src/modules/renter/renter.route.js";

const event = {
  RecordType: "SubscriptionChange",
  MessageStream: "synthetic-broadcast",
  ChangedAt: "2026-11-05T16:33:54.9070259Z",
  Recipient: "RENTER@example.invalid",
  Origin: "Recipient",
  SuppressSending: true,
  SuppressionReason: "ManualSuppression",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function setup(recipients = [{ _id: new Types.ObjectId() }]) {
  vi.stubEnv("POSTMARK_MARKETING_STREAM", "synthetic-broadcast");
  vi.stubEnv("POSTMARK_MESSAGE_STREAM", "outbound");
  const lean = vi.fn().mockResolvedValue(recipients);
  const limit = vi.fn().mockReturnValue({ lean });
  const select = vi.fn().mockReturnValue({ limit });
  vi.spyOn(RenterModel, "find").mockReturnValue({ select } as never);
  const update = vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
  return { update, recipients };
}

describe("Postmark marketing subscription webhook", () => {
  it("requires configured basic credentials", () => {
    vi.stubEnv("POSTMARK_MARKETING_WEBHOOK_USERNAME", "webhook-user");
    vi.stubEnv("POSTMARK_MARKETING_WEBHOOK_PASSWORD", "synthetic-password-with-32-characters");
    const auth = `Basic ${Buffer.from("webhook-user:synthetic-password-with-32-characters").toString("base64")}`;
    expect(validMarketingWebhookAuth(auth)).toBe(true);
    expect(validMarketingWebhookAuth("Basic invalid")).toBe(false);
    expect(validMarketingWebhookAuth(undefined)).toBe(false);
  });

  it("rejects an unauthorized HTTP request before looking up any renter", async () => {
    const { update } = setup();
    vi.stubEnv("POSTMARK_MARKETING_WEBHOOK_USERNAME", "webhook-user");
    vi.stubEnv("POSTMARK_MARKETING_WEBHOOK_PASSWORD", "synthetic-password-with-32-characters");
    const app = express();
    app.use(express.json(), renterRoutes);
    const response = await request(app).post("/marketing/postmark/subscription-change").send(event);
    expect(response.status).toBe(401);
    expect(RenterModel.find).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it.each(["ManualSuppression", "SpamComplaint"])("locks the unique renter for %s and makes retries idempotent", async (reason) => {
    const { update, recipients } = setup();
    await processMarketingSubscriptionChange({ ...event, SuppressionReason: reason });
    await processMarketingSubscriptionChange({ ...event, SuppressionReason: reason });
    expect(update).toHaveBeenCalledTimes(2);
    expect(update.mock.calls[0][0]).toMatchObject({ _id: recipients[0]._id, $nor: [{ marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter" }] });
    expect(update.mock.calls[0][1]).toMatchObject({ $set: { marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter", marketing_unsubscribed_date: new Date(event.ChangedAt) } });
  });

  it("ignores reactivations and unrelated suppression types", async () => {
    const { update } = setup();
    await processMarketingSubscriptionChange({ ...event, SuppressSending: false, SuppressionReason: null });
    await processMarketingSubscriptionChange({ ...event, SuppressionReason: "HardBounce" });
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects the wrong stream and ambiguous recipients without an update", async () => {
    const { update } = setup([{ _id: new Types.ObjectId() }, { _id: new Types.ObjectId() }]);
    await expect(processMarketingSubscriptionChange({ ...event, MessageStream: "outbound" })).rejects.toThrow();
    await expect(processMarketingSubscriptionChange(event)).rejects.toThrow("cannot be resolved uniquely");
    expect(update).not.toHaveBeenCalled();
  });
});
