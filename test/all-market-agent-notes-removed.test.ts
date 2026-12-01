// Section 10 (All Market Agent Notes) was removed from this release at the
// client's request. The original implementation and its tests are preserved on
// the archive/phase-10-section-10-agent-notes branch. These tests pin the
// removal: notes cannot be submitted, stored, emailed or read back, and All
// Market sharing uses the ordinary sharing path again.
import { describe, expect, it, vi } from "vitest";

import { dispatchSharedRequestNotification } from "../src/modules/pre-market/pre-market-share-notification.js";
import router from "../src/modules/pre-market/pre-market.route.js";
import { updateRequestVisibilitySchema } from "../src/modules/pre-market/pre-market.schema.js";
import { PreMarketService } from "../src/modules/pre-market/pre-market.service.js";
import { nonRegisteredAgentSharedRequestNotificationTemplate } from "../src/services/email-notification.templates.js";
import { emailService } from "../src/services/email.service.js";

const requestId = "507f1f77bcf86cd799439011";

function fixture(scope: "All Market" | "Upcoming", visibility: "PRIVATE" | "SHARED" = "PRIVATE", notifiedBefore = false) {
  const request = { _id: requestId, scope, visibility, shareConsent: true, ...(notifiedBefore ? { sharedVisibilityNotificationSentAt: new Date() } : {}) };
  const service = new PreMarketService() as any;
  service.getRequestById = vi.fn().mockResolvedValue(request);
  service.resolveRegisteredAgentIdForRequest = vi.fn().mockResolvedValue("agent-1");
  service.getAgentArchiveStatus = () => ({ isArchivedForAgent: false });
  service.getRegistrationDisclosureStatus = () => ({ registrationDisclosureConfirmed: true });
  service.preMarketRepository = {
    updateById: vi.fn().mockImplementation(async (_id: string, update: object) => ({ ...request, ...update })),
    releaseRequestLock: vi.fn().mockResolvedValue(undefined),
  };
  service.notifyNonRegisteredAgentsAboutSharedRequest = vi.fn().mockResolvedValue("no_recipients");
  return { service };
}

const parse = (body: object) => updateRequestVisibilitySchema.safeParse({ params: { requestId }, body });

describe("All Market Agent Notes removed from the active release", () => {
  it("rejects notes and share event IDs submitted directly to the API", () => {
    expect(parse({ visibility: "SHARED" }).success).toBe(true);
    expect(parse({ visibility: "PRIVATE" }).success).toBe(true);
    expect(parse({ visibility: "SHARED", notes: "" }).success).toBe(false);
    expect(parse({ visibility: "SHARED", notes: "Synthetic note" }).success).toBe(false);
    expect(parse({ visibility: "SHARED", shareEventId: "775097a3-2149-40be-9be4-630fe339f02b" }).success).toBe(false);
  });

  it.each(["All Market", "Upcoming"] as const)("shares a private %s request through the ordinary sharing path with one notification", async (scope) => {
    const { service } = fixture(scope);
    const updated = await service.updateRequestVisibility("agent-1", requestId, "SHARED");
    expect(updated.visibility).toBe("SHARED");
    const [, payload] = service.preMarketRepository.updateById.mock.calls[0];
    expect(Object.keys(payload).sort()).toEqual(["sharedVisibilityNotificationSentAt", "visibility"]);
    expect(service.notifyNonRegisteredAgentsAboutSharedRequest).toHaveBeenCalledTimes(1);
    expect(service.notifyNonRegisteredAgentsAboutSharedRequest).toHaveBeenCalledWith(expect.anything(), "agent-1");
  });

  it("does not repeat the share notification when an All Market request is shared again", async () => {
    const { service } = fixture("All Market", "PRIVATE", true);
    await service.updateRequestVisibility("agent-1", requestId, "SHARED");
    expect(service.notifyNonRegisteredAgentsAboutSharedRequest).not.toHaveBeenCalled();
  });

  it("keeps the existing sharing permissions", async () => {
    const { service } = fixture("All Market");
    await expect(service.updateRequestVisibility("other-agent", requestId, "SHARED")).rejects.toThrow("Only the registered agent");
    service.getRegistrationDisclosureStatus = () => ({ registrationDisclosureConfirmed: false });
    await expect(service.updateRequestVisibility("agent-1", requestId, "SHARED")).rejects.toThrow("Registration / Disclosure");
    service.getRequestById.mockResolvedValue({ _id: requestId, scope: "All Market", visibility: "PRIVATE", shareConsent: false });
    service.getRegistrationDisclosureStatus = () => ({ registrationDisclosureConfirmed: true });
    await expect(service.updateRequestVisibility("agent-1", requestId, "SHARED")).rejects.toThrow("Renter consent");
    expect(service.preMarketRepository.updateById).not.toHaveBeenCalled();
  });

  it("has no share-notes history endpoint or service", () => {
    expect(router.stack.some(layer => /all-market-shares/.test(layer.route?.path ?? ""))).toBe(false);
    expect((new PreMarketService() as any).getAllMarketShareHistory).toBeUndefined();
  });

  it("sends the share email without an Agent Notes section", async () => {
    const html = nonRegisteredAgentSharedRequestNotificationTemplate("Agent", "Renter", "R-1", "All Market", "1", "2", "start", "end", "1", "1", "area", "features", "preferences", "date", undefined, "#1890FF");
    expect(html).not.toContain("Agent Notes");
    expect(html.indexOf("Request ID:")).toBeLessThan(html.indexOf("Market Scope:"));

    const send = vi.spyOn(emailService, "sendNonRegisteredAgentSharedRequestNotification").mockResolvedValue({ success: true, deliveryOutcome: "accepted", messageId: "synthetic" } as never);
    await dispatchSharedRequestNotification({ _id: requestId, scope: "All Market" } as never, "agent-1", {
      getRecipients: async () => [{ userId: "u", name: "Synthetic Agent", email: "agent@example.invalid" }],
      findRenter: async () => ({ fullName: "Synthetic Renter" }),
      currency: () => "$1",
      date: () => "date",
      locations: () => "area",
      features: () => "features",
      easternTime: () => "time",
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).not.toHaveProperty("agentNotes");
    send.mockRestore();
  });
});
