import { describe, expect, it, vi } from "vitest";

import { authMiddleware } from "../src/middlewares/auth.middleware.js";
import router from "../src/modules/pre-market/pre-market.route.js";
import { updateRequestVisibilitySchema } from "../src/modules/pre-market/pre-market.schema.js";
import { PreMarketService } from "../src/modules/pre-market/pre-market.service.js";
import { nonRegisteredAgentSharedRequestNotificationTemplate } from "../src/services/email-notification.templates.js";

const eventId = "775097a3-2149-40be-9be4-630fe339f02b";
const requestId = "507f1f77bcf86cd799439011";

function fixture(scope = "All Market") {
  const request = { _id: requestId, scope, visibility: "PRIVATE", shareConsent: true };
  const service = new PreMarketService() as any;
  service.getRequestById = vi.fn().mockResolvedValue(request);
  service.resolveRegisteredAgentIdForRequest = vi.fn().mockResolvedValue("agent-1");
  service.getAgentArchiveStatus = () => ({ isArchivedForAgent: false });
  service.getRegistrationDisclosureStatus = () => ({ registrationDisclosureConfirmed: true });
  service.preMarketRepository = {
    getAllMarketShareHistory: vi.fn().mockResolvedValue({ visibility: "PRIVATE", allMarketShareHistory: [] }),
    recordAllMarketShare: vi.fn().mockResolvedValue({ ...request, visibility: "SHARED" }),
    updateById: vi.fn().mockResolvedValue({ ...request, visibility: "SHARED" }),
    setAllMarketShareNotificationStatus: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
  };
  service.dispatchAllMarketShareNotification = vi.fn().mockResolvedValue(undefined);
  service.notifyNonRegisteredAgentsAboutSharedRequest = vi.fn().mockResolvedValue("no_recipients");
  return { request, service };
}

describe("All Market share notes", () => {
  it("enforces the 350 character limit and UUID on the API body", () => {
    const parse = (notes: string) => updateRequestVisibilitySchema.safeParse({ params: { requestId }, body: { visibility: "SHARED", shareEventId: eventId, notes } });
    expect(parse("x".repeat(350)).success).toBe(true);
    expect(parse("x".repeat(351)).success).toBe(false);
    expect(updateRequestVisibilitySchema.safeParse({ params: { requestId }, body: { visibility: "SHARED", shareEventId: "invalid" } }).success).toBe(false);
  });

  it("persists an exact event snapshot before dispatching and permits blank notes", async () => {
    const { service } = fixture();
    await service.updateRequestVisibility("agent-1", requestId, "SHARED", { eventId, notes: "" });
    expect(service.preMarketRepository.recordAllMarketShare).toHaveBeenCalledWith(requestId, "agent-1", eventId, "");
    expect(service.dispatchAllMarketShareNotification).toHaveBeenCalledWith(expect.anything(), "agent-1", eventId, "");
  });

  it("does not dispatch if atomic sharing fails and rejects unauthorized injection", async () => {
    const { service } = fixture();
    service.preMarketRepository.recordAllMarketShare.mockRejectedValueOnce(new Error("transaction failed"));
    await expect(service.updateRequestVisibility("agent-1", requestId, "SHARED", { eventId, notes: "secret" })).rejects.toThrow();
    expect(service.dispatchAllMarketShareNotification).not.toHaveBeenCalled();
    await expect(service.updateRequestVisibility("other-agent", requestId, "SHARED", { eventId, notes: "secret" })).rejects.toThrow();
  });

  it("returns an existing identical event without a second notification", async () => {
    const { service, request } = fixture();
    request.visibility = "SHARED";
    service.preMarketRepository.getAllMarketShareHistory.mockResolvedValue({ visibility: "SHARED", allMarketShareHistory: [{ eventId, agentId: "agent-1", notes: "note" }] });
    await service.updateRequestVisibility("agent-1", requestId, "SHARED", { eventId, notes: "note" });
    expect(service.preMarketRepository.recordAllMarketShare).not.toHaveBeenCalled();
    expect(service.dispatchAllMarketShareNotification).not.toHaveBeenCalled();
  });

  it("uses the new event's notes on a later share instead of previous notes", async () => {
    const { service } = fixture();
    service.preMarketRepository.getAllMarketShareHistory.mockResolvedValue({ visibility: "PRIVATE", allMarketShareHistory: [{ eventId: "old-event", agentId: "agent-1", notes: "old notes" }] });
    await service.updateRequestVisibility("agent-1", requestId, "SHARED", { eventId, notes: "" });
    expect(service.preMarketRepository.recordAllMarketShare).toHaveBeenCalledWith(requestId, "agent-1", eventId, "");
    expect(service.dispatchAllMarketShareNotification).toHaveBeenCalledWith(expect.anything(), "agent-1", eventId, "");
  });

  it("leaves Upcoming sharing on its existing path and rejects notes on it", async () => {
    const { service } = fixture("Upcoming");
    await service.updateRequestVisibility("agent-1", requestId, "SHARED");
    expect(service.preMarketRepository.updateById).toHaveBeenCalled();
    await expect(service.updateRequestVisibility("agent-1", requestId, "SHARED", { notes: "note" })).rejects.toThrow();
  });

  it("returns history to the authorized Admin handler without putting it on the request", async () => {
    const { service } = fixture();
    service.preMarketRepository.getAllMarketShareHistory.mockResolvedValue({ visibility: "SHARED", allMarketShareHistory: [{ eventId, agentId: "agent-1", notes: "first share", sharedAt: new Date(), notificationStatus: "pending" }] });
    const history = await service.getAllMarketShareHistory(requestId);
    expect(history[0]).toMatchObject({ requestId, registeredAgentId: "agent-1", notes: "first share", notificationStatus: "pending" });
    expect(await service.getRequestById(requestId)).not.toHaveProperty("allMarketShareHistory");
  });

  it("records failed dispatch as unconfirmed rather than successful", async () => {
    const { service } = fixture();
    service.dispatchAllMarketShareNotification = (PreMarketService.prototype as any).dispatchAllMarketShareNotification;
    service.notifyNonRegisteredAgentsAboutSharedRequest.mockRejectedValue(new Error("timeout"));
    await service.dispatchAllMarketShareNotification({ _id: requestId }, "agent-1", eventId, "note");
    expect(service.preMarketRepository.setAllMarketShareNotificationStatus).toHaveBeenCalledWith(requestId, eventId, "sending", "unconfirmed");
  });

  it("renders escaped notes after Request ID and omits blank notes", () => {
    const render = (notes?: string) => nonRegisteredAgentSharedRequestNotificationTemplate("Agent", "Renter", "R-1", "All Market", "1", "2", "start", "end", "1", "1", "area", "features", "preferences", "date", undefined, "#1890FF", notes);
    const html = render("<script>\nsecond line");
    expect(html).toContain("&lt;script&gt;<br>second line");
    expect(html.indexOf("Request ID:")).toBeLessThan(html.indexOf("Agent Notes About the Renter"));
    expect(html.indexOf("Agent Notes About the Renter")).toBeLessThan(html.indexOf("Market Scope:"));
    expect(render("  ")).not.toContain("Agent Notes About the Renter");
  });

  it("protects history with token verification and Admin authorization", () => {
    const route = router.stack.find(layer => layer.route?.path === "/admin/requests/:requestId/all-market-shares")?.route;
    expect(route).toBeDefined();
    const handlers = route!.stack.map(layer => layer.handle);
    expect(handlers[0]).toBe(authMiddleware.verifyToken);
    for (const role of ["Agent", "Renter"]) {
      const next = vi.fn();
      handlers[1]({ user: { role, userId: "user" } } as any, {} as any, next);
      expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    }
    const next = vi.fn();
    handlers[1]({ user: { role: "Admin", userId: "admin" } } as any, {} as any, next);
    expect(next).toHaveBeenCalledWith();
  });
});
