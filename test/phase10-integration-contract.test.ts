import { describe, expect, it } from "vitest";

import { agentMatchSearchSchema, updateRequestVisibilitySchema } from "../src/modules/pre-market/pre-market.schema.js";
import { htmlToPlainText } from "../src/services/email.transporter.js";
import { resolveReferralDecision } from "../src/services/referral-powerform.js";

describe("Phase 10 integrated contracts", () => {
  it("accepts independent Direct Renters and All Market note contracts", () => {
    const share = updateRequestVisibilitySchema.safeParse({ params: { requestId: "507f1f77bcf86cd799439011" }, body: { visibility: "SHARED", shareEventId: "775097a3-2149-40be-9be4-630fe339f02b", notes: "x".repeat(351) } });
    expect(share.success).toBe(false);
    expect(agentMatchSearchSchema.shape.body.shape.directRenters.safeParse(true).success).toBe(true);
  });

  it("keeps referral failures structured and HTML-to-text conversion available", () => {
    const decision = resolveReferralDecision({} as never);
    expect(decision.status).toBe("unresolved");
    expect(htmlToPlainText("<p>Buyer interest</p>")).toContain("Buyer interest");
  });
});
