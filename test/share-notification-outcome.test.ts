import { afterEach, describe, expect, it, vi } from "vitest";

import { PreMarketService } from "../src/modules/pre-market/pre-market.service.js";
import { emailService } from "../src/services/email.service.js";

afterEach(() => vi.restoreAllMocks());

describe("All Market recipient outcome aggregation", () => {
  it.each([
    [["accepted", "accepted"], "dispatch_returned_success"],
    [["accepted", "uncertain"], "unconfirmed"],
    [["accepted", "failed"], "unconfirmed"],
    [["accepted", "suppressed"], "suppressed"],
    [["suppressed", "uncertain"], "unconfirmed"],
    [["suppressed", "suppressed"], "suppressed"],
    [["accepted", "unknown"], "unconfirmed"],
  ] as Array<[string[], string]>)("does not report incomplete recipients as complete acceptance: %j", async (outcomes, expected) => {
    const service = new PreMarketService() as any;
    service.getNonRegisteredAgentRecipientsForSharedRequestNotification = vi.fn().mockResolvedValue(
      outcomes.map((_, index) => ({ userId: String(index), name: "Synthetic Agent", email: `agent${index}@example.invalid` })),
    );
    const send = vi.spyOn(emailService, "sendNonRegisteredAgentSharedRequestNotification");
    for (const outcome of outcomes) {
      send.mockResolvedValueOnce({
        success: outcome === "accepted" || outcome === "suppressed" || outcome === "unknown",
        ...(outcome === "unknown" ? {} : { deliveryOutcome: outcome }),
        messageId: outcome === "accepted" ? "synthetic-id" : "",
        timestamp: new Date(), 
        attempt: 1, 
        maxAttempts: 1,
      } as never);
    }
    expect(await service.notifyNonRegisteredAgentsAboutSharedRequest({ _id: "synthetic-request", scope: "All Market" }, "synthetic-agent")).toBe(expected);
    expect(send).toHaveBeenCalledTimes(outcomes.length);
  });
});
