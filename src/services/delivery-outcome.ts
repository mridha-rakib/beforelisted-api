import type { IEmailResponse } from "./email.types.js";

export function deliveryOutcome(result: IEmailResponse): "accepted" | "failed" | "uncertain" | "suppressed" {
  if (result.suppressed || result.deliveryOutcome === "suppressed" || result.messageId?.startsWith("sandbox-")) 
    return "suppressed";
  if (result.deliveryOutcome === "uncertain" || result.deliveryOutcome === "failed") 
    return result.deliveryOutcome;
  if (result.error) 
    return "uncertain";
  return result.deliveryOutcome === "accepted" && typeof result.messageId === "string" && Boolean(result.messageId.trim()) && result.messageId !== "undefined" ? "accepted" : "uncertain";
}
