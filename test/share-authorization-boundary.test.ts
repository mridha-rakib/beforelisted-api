import { afterEach, describe, expect, it, vi } from "vitest";

import { AllMarketShareModel } from "../src/modules/pre-market/all-market-share.model.js";
import { PreMarketRepository } from "../src/modules/pre-market/pre-market.repository.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";
import { TransactionHelper } from "../src/utils/transaction.utils.js";

afterEach(() => vi.restoreAllMocks());
describe("share transaction authorization", () => {
  const agent = "507f1f77bcf86cd799439011";
  const renter = "507f1f77bcf86cd799439012";
  function setup() {
    const service = new PreMarketRepository() as any;
    const session = {};
    vi.spyOn(TransactionHelper, "withTransaction").mockImplementation(async callback => callback(session as never));
    service.model = { findById: vi.fn(() => ({ select: () => ({ session: () => ({ lean: async () => ({ renterId: renter }) }) }) })), findOneAndUpdate: vi.fn().mockResolvedValue(null) };
    const record = vi.spyOn(AllMarketShareModel, "create").mockResolvedValue([] as never);
    return { service, session, record };
  }
  it("does not share or write an event after persisted ownership was reassigned", async () => {
    const { service, record } = setup();
    const fence = vi.spyOn(RenterModel, "findOneAndUpdate").mockResolvedValue(null);
    expect(await service.recordAllMarketShare("request", agent, "event", "notes")).toBeNull();
    expect(fence.mock.calls[0][0]).toMatchObject({ userId: renter, referredByAgentId: agent, isDeleted: false });
    expect(service.model.findOneAndUpdate).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
  it("checks current consent, activity, deletion and agent archives at request write", async () => {
    const { service, record } = setup();
    vi.spyOn(RenterModel, "findOneAndUpdate").mockResolvedValue({} as never);
    expect(await service.recordAllMarketShare("request", agent, "event", "notes")).toBeNull();
    expect(service.model.findOneAndUpdate.mock.calls[0][0]).toMatchObject({ renterId: renter, visibility: "PRIVATE", scope: "All Market", shareConsent: true, isActive: true, isDeleted: false });
    const predicate = service.model.findOneAndUpdate.mock.calls[0][0];
    expect(String(predicate["agentArchives.agentId"].$ne)).toBe(agent);
    expect(String(predicate.registrationDisclosureConfirmations.$elemMatch.agentId)).toBe(agent);
    expect(record).not.toHaveBeenCalled();
  });
  it("writes the visibility and immutable event snapshot in the same transaction", async () => {
    const { service, session, record } = setup();
    const fence = vi.spyOn(RenterModel, "findOneAndUpdate").mockResolvedValue({} as never);
    const updated = { _id: "request", visibility: "SHARED" };
    service.model.findOneAndUpdate.mockResolvedValue(updated);
    expect(await service.recordAllMarketShare("request", agent, "event", "notes")).toBe(updated);
    expect(fence.mock.calls[0][2]).toMatchObject({ session });
    expect(service.model.findOneAndUpdate.mock.calls[0][2]).toMatchObject({ session });
    expect(record).toHaveBeenCalledWith([expect.objectContaining({ requestId: "request", agentId: agent, eventId: "event", notes: "notes", origin: "agent_confirmed", notificationStatus: "pending" })], { session });
  });
});
