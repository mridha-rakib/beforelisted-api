import { afterEach, describe, expect, it, vi } from "vitest";

import * as secondary from "../src/services/agent-secondary-email.service.js";
import { EmailService } from "../src/services/email.service.js";
import * as configured from "../src/services/secondary-copy-outbox.service.js";

afterEach(() => vi.restoreAllMocks());
describe("primary and secondary delivery outcomes", () => {
  const options = { to: "synthetic@example.invalid", subject: "Synthetic", html: "<p>Synthetic</p>" };
  it("does not report uncertain primary submission as success", async () => {
    vi.spyOn(secondary, "findSecondarySystemTargets").mockResolvedValue([]);
    const service = new EmailService() as any;
    service.transporter = { send: vi.fn().mockResolvedValue({ deliveryOutcome: "uncertain", messageId: "", timestamp: new Date(), retries: 0 }) };
    expect(await service.sendEmail(options, "SYNTHETIC", "synthetic@example.invalid")).toMatchObject({ success: false, deliveryOutcome: "uncertain" });
  });
  it("blocks primary when required secondary configuration is missing", async () => {
    vi.spyOn(secondary, "findSecondarySystemTargets").mockResolvedValue([{ agentUserId: "507f1f77bcf86cd799439011", recipient: "copy@example.invalid" }]);
    vi.spyOn(configured, "configuredSecondaryCopyOutbox").mockImplementation(() => {
      throw new Error("configuration");
    });
    const service = new EmailService() as any;
    const send = vi.fn();
    service.transporter = { send };
    expect(await service.sendEmail(options, "SYNTHETIC", "synthetic@example.invalid")).toMatchObject({ success: false });
    expect(send).not.toHaveBeenCalled();
  });
  it("blocks primary if recipient lookup fails", async () => {
    vi.spyOn(secondary, "findSecondarySystemTargets").mockRejectedValue(new Error("lookup"));
    const service = new EmailService() as any;
    const send = vi.fn();
    service.transporter = { send };
    expect(await service.sendEmail(options, "SYNTHETIC", "synthetic@example.invalid")).toMatchObject({ success: false });
    expect(send).not.toHaveBeenCalled();
  });
  it("blocks primary if the first durable intent cannot be persisted", async () => {
    vi.spyOn(secondary, "findSecondarySystemTargets").mockResolvedValue([{ agentUserId: "507f1f77bcf86cd799439011", recipient: "copy@example.invalid" }]);
    const outbox = { prepare: vi.fn().mockRejectedValue(new Error("persistence")), markPrimaryUnconfirmed: vi.fn() };
    vi.spyOn(configured, "configuredSecondaryCopyOutbox").mockReturnValue({ outbox, retentionMs: 1000 } as never);
    const service = new EmailService() as any;
    const send = vi.fn();
    service.transporter = { send };
    expect(await service.sendEmail(options, "SYNTHETIC", "synthetic@example.invalid")).toMatchObject({ success: false });
    expect(send).not.toHaveBeenCalled();
    expect(outbox.markPrimaryUnconfirmed).not.toHaveBeenCalled();
  });
  it("retains prepared intent for review after an uncertain primary dispatch", async () => {
    vi.spyOn(secondary, "findSecondarySystemTargets").mockResolvedValue([{ agentUserId: "507f1f77bcf86cd799439011", recipient: "copy@example.invalid" }]);
    const outbox = { prepare: vi.fn().mockResolvedValue("intent-one"), markPrimaryUnconfirmed: vi.fn().mockResolvedValue(undefined), markPrimaryAccepted: vi.fn() };
    vi.spyOn(configured, "configuredSecondaryCopyOutbox").mockReturnValue({ outbox, retentionMs: 1000 } as never);
    const service = new EmailService() as any;
    service.transporter = { send: vi.fn().mockResolvedValue({ deliveryOutcome: "uncertain", messageId: "", timestamp: new Date(), retries: 0 }) };
    expect(await service.sendEmail(options, "SYNTHETIC", "synthetic@example.invalid")).toMatchObject({ success: false, deliveryOutcome: "uncertain" });
    expect(outbox.markPrimaryUnconfirmed).toHaveBeenCalledWith("intent-one");
    expect(outbox.markPrimaryAccepted).not.toHaveBeenCalled();
  });
  it("moves partially prepared intents to review without dispatching primary", async () => {
    vi.spyOn(secondary, "findSecondarySystemTargets").mockResolvedValue([{ agentUserId: "507f1f77bcf86cd799439011", recipient: "one@example.invalid" }, { agentUserId: "507f1f77bcf86cd799439012", recipient: "two@example.invalid" }]);
    const outbox = { prepare: vi.fn().mockResolvedValueOnce("intent-one").mockRejectedValueOnce(new Error("persistence")), markPrimaryUnconfirmed: vi.fn().mockResolvedValue(undefined) };
    vi.spyOn(configured, "configuredSecondaryCopyOutbox").mockReturnValue({ outbox, retentionMs: 1000 } as never);
    const service = new EmailService() as any;
    const send = vi.fn();
    service.transporter = { send };
    expect(await service.sendEmail(options, "SYNTHETIC", "synthetic@example.invalid")).toMatchObject({ success: false });
    expect(outbox.markPrimaryUnconfirmed).toHaveBeenCalledWith("intent-one");
    expect(send).not.toHaveBeenCalled();
  });
});
