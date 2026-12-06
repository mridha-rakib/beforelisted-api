// NOT EXECUTED. Pure synthetic provider-response fixtures.
import { describe, expect, it } from "vitest";

import type { IEmailResponse } from "../src/services/email.types.js";

import { marketingDeliveryResult } from "../src/services/marketing-delivery-result.js";

describe("marketing delivery provider evidence", () => {
  const base: IEmailResponse = { response: "synthetic", messageId: "", timestamp: new Date(), retries: 0 };
  it("preserves an accepted provider ID without claiming inbox delivery", () => {
    expect(marketingDeliveryResult({ ...base, deliveryOutcome: "accepted", messageId: "synthetic-provider-id" }))
      .toEqual({ outcome: "sent", messageId: "synthetic-provider-id" });
  });
  it.each(["", " ", "undefined", "null"])("does not synthesize acceptance for ID %s", (messageId) => {
    expect(marketingDeliveryResult({ ...base, deliveryOutcome: "accepted", messageId })).toEqual({ outcome: "uncertain" });
  });
  it("retains known provider evidence while preserving uncertainty", () => {
    expect(marketingDeliveryResult({ ...base, deliveryOutcome: "uncertain", messageId: "synthetic-provider-id" }))
      .toEqual({ outcome: "uncertain", messageId: "synthetic-provider-id" });
  });
  it.each(["failed", "uncertain"] as const)("preserves %s without fabricating a message ID", (deliveryOutcome) => {
    expect(marketingDeliveryResult({ ...base, deliveryOutcome })).toEqual({ outcome: deliveryOutcome });
  });
  it("never records a sandbox ID as provider evidence", () => {
    expect(marketingDeliveryResult({ ...base, deliveryOutcome: "accepted", messageId: "sandbox-synthetic" }))
      .toEqual({ outcome: "suppressed" });
  });
});
