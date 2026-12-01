import type { IEmailResponse } from "./email.types.js";

import { deliveryOutcome } from "./delivery-outcome.js";

export type MarketingDeliveryResult = {
  outcome: "sent" | "suppressed" | "uncertain" | "failed";
  messageId?: string;
};

/** Provider acceptance is distinct from inbox delivery; never synthesize an ID. */
export function marketingDeliveryResult(response: IEmailResponse): MarketingDeliveryResult {
  const outcome = deliveryOutcome(response);
  const id = typeof response.messageId === "string" ? response.messageId.trim() : "";
  const messageId = id && id !== "undefined" && id !== "null" && !id.startsWith("sandbox-") ? id : undefined;
  if (outcome === "accepted" && messageId) 
    return { outcome: "sent", messageId };
  return {
    outcome: outcome === "accepted" ? "uncertain" : outcome,
    ...(outcome !== "suppressed" && messageId ? { messageId } : {}),
  };
}
