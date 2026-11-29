import mongoose, { Types } from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AllMarketShareModel } from "../src/modules/pre-market/all-market-share.model.js";
import { PreMarketRequestModel } from "../src/modules/pre-market/pre-market.model.js";
import { PreMarketRepository } from "../src/modules/pre-market/pre-market.repository.js";
import { LeaseRenewalEventModel } from "../src/modules/renter/lease-renewal-event.model.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";

const integration = process.env.SECTION5_LOCAL_REPLICA === "1" ? describe : describe.skip;
integration("Phase 10 actual replica-set atomicity", () => {
  const agent = new Types.ObjectId();
  const other = new Types.ObjectId();
  const renter = new Types.ObjectId();
  const request = new Types.ObjectId();
  const repository = new PreMarketRepository();
  beforeAll(async () => {
    await mongoose.connect(`mongodb://127.0.0.1:29480/phase10_atomic_${process.pid}?replicaSet=section5outbox`, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([AllMarketShareModel.init(), PreMarketRequestModel.init(), RenterModel.init(), LeaseRenewalEventModel.init()]);
  });
  beforeEach(async () => {
    await Promise.all([AllMarketShareModel.deleteMany({}), PreMarketRequestModel.deleteMany({}), RenterModel.deleteMany({}), LeaseRenewalEventModel.deleteMany({})]);
    await RenterModel.create({ userId: renter, referredByAgentId: agent, fullName: "Synthetic Renter", email: "renter@example.invalid", registrationType: "agent_referral" });
    // Synthetic minimal persisted request; only the actual ownership/write predicates are exercised.
    await PreMarketRequestModel.collection.insertOne({ _id: request, renterId: renter, scope: "All Market", visibility: "PRIVATE", shareConsent: true, isActive: true, isDeleted: false, registrationDisclosureConfirmations: [{ agentId: agent, confirmedAt: new Date() }] });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await mongoose.disconnect();
  });

  it("commits visibility and exactly one immutable share for concurrent duplicate requests", async () => {
    const outcomes = await Promise.all(Array.from({ length: 6 }, () => repository.recordAllMarketShare(String(request), String(agent), "same-synthetic-event", "Synthetic notes")));
    expect(outcomes.filter(Boolean)).toHaveLength(1);
    expect(await AllMarketShareModel.countDocuments({ requestId: request })).toBe(1);
    expect((await PreMarketRequestModel.findById(request))?.visibility).toBe("SHARED");
  });

  it("rolls back visibility when the immutable event cannot be written", async () => {
    vi.spyOn(AllMarketShareModel, "create").mockRejectedValueOnce(new Error("Synthetic event write failure"));
    await expect(repository.recordAllMarketShare(String(request), String(agent), "rollback-event", "")).rejects.toThrow("Synthetic event write failure");
    expect((await PreMarketRequestModel.findById(request))?.visibility).toBe("PRIVATE");
    expect(await AllMarketShareModel.countDocuments({})).toBe(0);
  });

  it("rechecks persisted ownership after a concurrent reassignment commits", async () => {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      await RenterModel.updateOne({ userId: renter }, { $set: { referredByAgentId: other } }, { session });
      let fenceStarted!: () => void;
      const entered = new Promise<void>((resolve) => {
        fenceStarted = resolve;
      });
      const original = RenterModel.findOneAndUpdate.bind(RenterModel);
      vi.spyOn(RenterModel, "findOneAndUpdate").mockImplementation(((...args: Parameters<typeof original>) => {
        fenceStarted();
        return original(...args);
      }) as typeof original);
      const share = repository.recordAllMarketShare(String(request), String(agent), "reassignment-event", "");
      await entered;
      await session.commitTransaction();
      expect(await share).toBeNull();
      expect(await AllMarketShareModel.countDocuments({})).toBe(0);
      expect((await PreMarketRequestModel.findById(request))?.visibility).toBe("PRIVATE");
    }
    finally {
      if (session.inTransaction()) 
        await session.abortTransaction();
      await session.endSession();
    }
  });

  it("rejects owner writes after a concurrent All Market transition", async () => {
    await PreMarketRequestModel.updateOne({ _id: request }, { $set: { scope: "Upcoming" } });
    await PreMarketRequestModel.updateOne({ _id: request }, { $set: { scope: "All Market" } });
    expect(await repository.addOwnerRepresentationMatch(String(request), String(agent), {}, "Synthetic", "Upcoming", "One Month Rent")).toBeNull();
    expect((await PreMarketRequestModel.findById(request))?.ownerRepresentationMatches).toHaveLength(0);
  });

  it("allows only one cycle claim and never overwrites an accepted outcome", async () => {
    const input = { renterId: renter, cycle: 1, dueAt: new Date(), status: "processing", updatedAt: new Date() };
    const claims = await Promise.allSettled(Array.from({ length: 8 }, () => LeaseRenewalEventModel.create(input)));
    expect(claims.filter(item => item.status === "fulfilled")).toHaveLength(1);
    expect(claims.filter(item => item.status === "rejected").every(item => (item as PromiseRejectedResult).reason.code === 11000)).toBe(true);
    expect((await LeaseRenewalEventModel.updateOne({ renterId: renter, cycle: 1, status: "processing" }, { $set: { status: "accepted", messageId: "synthetic-provider-message" } }, { writeConcern: { w: "majority" } })).modifiedCount).toBe(1);
    expect((await LeaseRenewalEventModel.updateOne({ renterId: renter, cycle: 1, status: "processing" }, { $set: { status: "uncertain" } })).modifiedCount).toBe(0);
    expect(await LeaseRenewalEventModel.findOne({ renterId: renter, cycle: 1 }).lean()).toMatchObject({ status: "accepted", messageId: "synthetic-provider-message" });
  });
});
