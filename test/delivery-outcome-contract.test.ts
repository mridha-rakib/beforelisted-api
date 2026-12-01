import { describe, expect, it } from "vitest";

import type { IEmailResponse } from "../src/services/email.types.js";

import { deliveryOutcome } from "../src/services/delivery-outcome.js";

describe("provider delivery contract", () => {
  const base: IEmailResponse = { messageId: "", response: "", timestamp: new Date(), retries: 0 };
  it.each([
    [{ deliveryOutcome: "accepted", messageId: "provider-id" }, "accepted"],
    [{ deliveryOutcome: "accepted", messageId: "" }, "uncertain"],
    [{ deliveryOutcome: "accepted", messageId: "undefined" }, "uncertain"],
    [{ deliveryOutcome: "uncertain", messageId: "provider-id" }, "uncertain"],
    [{ deliveryOutcome: "failed" }, "failed"],
    [{ deliveryOutcome: "suppressed" }, "suppressed"],
    [{ messageId: "sandbox-synthetic" }, "suppressed"],
    [{ error: new Error("timeout") }, "uncertain"],
    [{}, "uncertain"],
  ] as const)("classifies %o as %s", (extra, expected) => {
    expect(deliveryOutcome({ ...base, ...extra })).toBe(expected);
  });
});
