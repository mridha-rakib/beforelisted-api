import { describe, expect, it, vi } from "vitest";

import { emailConfig } from "../src/config/email.config.js";
import { PostmarkEmailTransporter } from "../src/services/email.transporter.js";

describe("single request provider responses", () => {
  it.each([
    [{ status: 200, data: { ErrorCode: 0, MessageID: "synthetic-id" } }, "accepted"],
    [{ status: 200, data: { ErrorCode: 0 } }, "uncertain"],
    [{ status: 200, data: null }, "uncertain"],
  ])("validates the regular transport response used by guarded marketing", async (response, expected) => {
    const transporter = new PostmarkEmailTransporter({ ...emailConfig, maxRetries: 1, postmark: { ...emailConfig.postmark, sandboxMode: false } }) as any;
    transporter.client = { post: vi.fn().mockResolvedValue(response) };
    expect(await transporter.send({ to: "synthetic@example.invalid", subject: "Synthetic", html: "<p>Synthetic</p>" })).toMatchObject({ deliveryOutcome: expected });
    expect(transporter.client.post).toHaveBeenCalledOnce();
  });
  it("suppresses regular transport in sandbox without provider traffic", async () => {
    const transporter = new PostmarkEmailTransporter({ ...emailConfig, postmark: { ...emailConfig.postmark, sandboxMode: true } }) as any;
    transporter.client = { post: vi.fn() };
    expect(await transporter.send({ to: "synthetic@example.invalid", subject: "Synthetic", html: "" })).toMatchObject({ deliveryOutcome: "suppressed" });
    expect(transporter.client.post).not.toHaveBeenCalled();
  });
  it("returns explicit uncertainty after a single permitted regular timeout", async () => {
    const transporter = new PostmarkEmailTransporter({ ...emailConfig, maxRetries: 1, postmark: { ...emailConfig.postmark, sandboxMode: false } }) as any;
    transporter.client = { post: vi.fn().mockRejectedValue(new Error("synthetic timeout")) };
    expect(await transporter.send({ to: "synthetic@example.invalid", subject: "Synthetic", html: "" })).toMatchObject({ deliveryOutcome: "uncertain", messageId: "" });
    expect(transporter.client.post).toHaveBeenCalledOnce();
  });
  it.each([
    [{ status: 200, data: { ErrorCode: 0, MessageID: "synthetic-id" } }, "accepted"],
    [{ status: 200, data: { ErrorCode: 0 } }, "uncertain"],
    [{ status: 200, data: null }, "uncertain"],
    [{ status: 200, data: { ErrorCode: 123, MessageID: "synthetic-id" } }, "uncertain"],
    [{ status: 422, data: {} }, "failed"],
  ])("classifies provider response without a real API call", async (response, expected) => {
    const transporter = new PostmarkEmailTransporter({ ...emailConfig, postmark: { ...emailConfig.postmark, sandboxMode: false } }) as any;
    transporter.client = { post: vi.fn().mockResolvedValue(response) };
    const result = await transporter.send({ to: "synthetic@example.invalid", subject: "Synthetic", text: "Synthetic", html: "", deliveryPolicy: "crm-single-attempt" });
    expect(result.deliveryOutcome).toBe(expected);
    expect(transporter.client.post).toHaveBeenCalledOnce();
  });
  it("preserves timeout uncertainty without a retry", async () => {
    const transporter = new PostmarkEmailTransporter({ ...emailConfig, postmark: { ...emailConfig.postmark, sandboxMode: false } }) as any;
    transporter.client = { post: vi.fn().mockRejectedValue(new Error("timeout")) };
    expect(await transporter.send({ to: "synthetic@example.invalid", subject: "Synthetic", text: "Synthetic", html: "", deliveryPolicy: "crm-single-attempt" })).toMatchObject({ deliveryOutcome: "uncertain" });
    expect(transporter.client.post).toHaveBeenCalledOnce();
  });
});
