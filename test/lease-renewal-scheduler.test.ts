import { afterEach, describe, expect, it, vi } from "vitest";

import { LeaseRenewalEventModel } from "../src/modules/renter/lease-renewal-event.model.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";
import { User } from "../src/modules/user/user.model.js";
import { processLeaseRenewalRenter } from "../src/services/lease-renewal-scheduler.js";

const mockState = vi.hoisted(() => ({ candidate: vi.fn(), send: vi.fn() }));
vi.mock("../src/services/lease-renewal-candidate.js", () => ({ loadLeaseRenewalCandidate: mockState.candidate }));
vi.mock("../src/services/marketing-email.service.js", () => ({ sendMarketingEmail: mockState.send }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks(); 
});

describe("lease renewal durable cycle processing", () => {
  function setup() {
    const now = new Date("2025-11-15T12:00:00Z");
    vi.spyOn(RenterModel, "findOne").mockReturnValue({ lean: async () => ({ userId: "user", referredByAgentId: "agent", fullName: "Renter Example" }) } as never);
    vi.spyOn(User, "findById").mockImplementation((id: any) => ({ select: () => ({ lean: async () => id === "user" ? { createdAt: new Date("2025-01-15T12:00:00Z") } : { role: "Agent", fullName: "Agent Example" } }) }) as never);
    mockState.candidate.mockResolvedValue({ status: "eligible", cycle: 1 });
    mockState.send.mockResolvedValue({ outcome: "sent", messageId: "synthetic-provider-id" });
    const update = vi.spyOn(LeaseRenewalEventModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    return { now, update };
  }
  it("claims a cycle once when two workers race", async () => {
    const { now, update } = setup();
    let claimed = false;
    vi.spyOn(LeaseRenewalEventModel, "create").mockImplementation(async () => {
      if (claimed) 
        throw Object.assign(new Error("duplicate"), { code: 11000 });
      claimed = true;
      return {} as never; 
    });
    await Promise.all([processLeaseRenewalRenter("renter", now), processLeaseRenewalRenter("renter", now)]);
    expect(mockState.send).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ status: "accepted", messageId: "synthetic-provider-id" }) }), expect.objectContaining({ writeConcern: { w: "majority" } }));
  });
  it("persists an uncertain outcome without automatically resending", async () => {
    const { now, update } = setup();
    vi.spyOn(LeaseRenewalEventModel, "create").mockResolvedValue({} as never);
    mockState.send.mockRejectedValue(new Error("provider timeout"));
    await processLeaseRenewalRenter("renter", now);
    expect(mockState.send).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ status: "uncertain" }) }), expect.objectContaining({ writeConcern: { w: "majority" } }));
  });
  it("records an ineligible cycle as skipped without sending", async () => {
    const { now, update } = setup();
    vi.spyOn(LeaseRenewalEventModel, "create").mockResolvedValue({} as never);
    mockState.candidate.mockResolvedValue({ status: "ineligible" });
    await processLeaseRenewalRenter("renter", now);
    expect(mockState.send).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ status: "skipped" }) }), expect.objectContaining({ writeConcern: { w: "majority" } }));
  });
  it("retains the provider ID when acceptance persistence fails, without another send", async () => {
    const { now, update } = setup();
    vi.spyOn(LeaseRenewalEventModel, "create").mockResolvedValue({} as never);
    update.mockRejectedValueOnce(new Error("synthetic persistence failure"));
    await processLeaseRenewalRenter("renter", now);
    expect(mockState.send).toHaveBeenCalledOnce();
    expect(update).toHaveBeenNthCalledWith(1, { renterId: "renter", cycle: 1, status: "processing" }, { $set: expect.objectContaining({ status: "accepted", messageId: "synthetic-provider-id" }) }, { writeConcern: { w: "majority" } });
    expect(update).toHaveBeenNthCalledWith(2, { renterId: "renter", cycle: 1, status: "processing" }, { $set: expect.objectContaining({ status: "uncertain", messageId: "synthetic-provider-id" }) }, { writeConcern: { w: "majority" } });
  });
  it("does not overwrite a terminal outcome or resend when CAS updates do not match", async () => {
    const { now, update } = setup();
    vi.spyOn(LeaseRenewalEventModel, "create").mockResolvedValue({} as never);
    update.mockResolvedValue({ modifiedCount: 0 } as never);
    await processLeaseRenewalRenter("renter", now);
    expect(mockState.send).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledTimes(2);
    for (const call of update.mock.calls) expect(call[0]).toEqual({ renterId: "renter", cycle: 1, status: "processing" });
  });
  it("never accepts a result lacking a real provider ID", async () => {
    const { now, update } = setup();
    vi.spyOn(LeaseRenewalEventModel, "create").mockResolvedValue({} as never);
    mockState.send.mockResolvedValue({ outcome: "sent" });
    await processLeaseRenewalRenter("renter", now);
    expect(update.mock.calls[0][1]).toMatchObject({ $set: { status: "uncertain" } });
    expect(update.mock.calls[0][1]).not.toHaveProperty("$set.messageId");
  });
  it("rejects a changed registered agent in the last eligibility callback", async () => {
    const { now } = setup();
    vi.spyOn(LeaseRenewalEventModel, "create").mockResolvedValue({} as never);
    mockState.send.mockImplementation(async (_id, _template, beforeAttempt) => {
      vi.mocked(RenterModel.findOne).mockReturnValue({ lean: async () => ({ referredByAgentId: "different-agent" }) } as never);
      expect(await beforeAttempt()).toBe(false);
      return { outcome: "suppressed" };
    });
    await processLeaseRenewalRenter("renter", now);
    expect(mockState.send).toHaveBeenCalledOnce();
  });
});
