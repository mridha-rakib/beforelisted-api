import { describe, expect, it, vi } from "vitest";

import { PostmarkEmailTransporter } from "../src/services/email.transporter.js";

function fixture() {
  const transporter = Object.create(PostmarkEmailTransporter.prototype) as any;
  transporter.config = { from: { name: "Synthetic", email: "sender@example.invalid" } };
  transporter.postmarkConfig = { sandboxMode: false, messageStream: "synthetic-broadcast" };
  transporter.maxRetries = 2;
  transporter.retryDelayMs = 0;
  transporter.sleep = vi.fn().mockResolvedValue(undefined);
  transporter.client = { post: vi.fn() };
  return transporter;
}

const options = { to: "renter@example.invalid", subject: "Synthetic", html: "<p>Synthetic</p>" };

describe("marketing eligibility before each provider attempt", () => {
  it("does not submit a stale queued message when already unsubscribed", async () => {
    const transport = fixture();
    expect((await transport.send(options, async () => false)).suppressed).toBe(true);
    expect(transport.client.post).not.toHaveBeenCalled();
  });

  it("rechecks after a provider failure and stops if the renter unsubscribed", async () => {
    const transport = fixture();
    transport.client.post.mockRejectedValueOnce(new Error("synthetic provider failure"));
    const eligible = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await transport.send(options, eligible)).suppressed).toBe(true);
    expect(transport.client.post).toHaveBeenCalledTimes(1);
    expect(eligible).toHaveBeenCalledTimes(3);
  });

  it("fails closed if eligibility cannot be read", async () => {
    const transport = fixture();
    await expect(transport.send(options, async () => {
      throw new Error("synthetic lookup failure");
    })).rejects.toThrow("lookup failure");
    expect(transport.client.post).not.toHaveBeenCalled();
  });

  it("retries only while eligible and propagates provider failure", async () => {
    const transport = fixture();
    transport.client.post.mockRejectedValue(new Error("synthetic provider failure"));
    const eligible = vi.fn().mockResolvedValue(true);
    const result = await transport.send(options, eligible);
    expect(result.error?.message).toBe("synthetic provider failure");
    expect(transport.client.post).toHaveBeenCalledTimes(2);
    expect(eligible).toHaveBeenCalledTimes(3);
  });

  it("preserves the transactional path when no eligibility guard is supplied", async () => {
    const transport = fixture();
    transport.client.post.mockResolvedValue({ status: 200, data: { ErrorCode: 0, MessageID: "synthetic-message" } });
    const result = await transport.send(options);
    expect(result.messageId).toBe("synthetic-message");
    expect(transport.client.post).toHaveBeenCalledTimes(1);
  });
});
