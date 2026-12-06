import mongoose, { Types } from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PreMarketRequestModel } from "../src/modules/pre-market/pre-market.model.js";
import { PreMarketRepository } from "../src/modules/pre-market/pre-market.repository.js";
import { LeaseRenewalEventModel } from "../src/modules/renter/lease-renewal-event.model.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";

const integration = process.env.SECTION5_LOCAL_REPLICA === "1" ? describe : describe.skip;
integration("Phase 10 actual replica-set atomicity", () => {
  const agent = new Types.ObjectId();
  const renter = new Types.ObjectId();
  const request = new Types.ObjectId();
  const repository = new PreMarketRepository();
  beforeAll(async () => {
    await mongoose.connect(`mongodb://127.0.0.1:29480/phase10_atomic_${process.pid}?replicaSet=section5outbox`, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([PreMarketRequestModel.init(), RenterModel.init(), LeaseRenewalEventModel.init()]);
  });
  beforeEach(async () => {
    await Promise.all([PreMarketRequestModel.deleteMany({}), RenterModel.deleteMany({}), LeaseRenewalEventModel.deleteMany({})]);
    await RenterModel.create({ userId: renter, referredByAgentId: agent, fullName: "Synthetic Renter", email: "renter@example.invalid", registrationType: "agent_referral" });
    // Synthetic minimal persisted request; only the actual ownership/write predicates are exercised.
    await PreMarketRequestModel.collection.insertOne({ _id: request, renterId: renter, scope: "All Market", visibility: "PRIVATE", shareConsent: true, isActive: true, isDeleted: false, registrationDisclosureConfirmations: [{ agentId: agent, confirmedAt: new Date() }] });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await mongoose.disconnect();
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
