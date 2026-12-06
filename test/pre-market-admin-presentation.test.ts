import { describe, expect, it, vi } from "vitest";

import { PreMarketService } from "../src/modules/pre-market/pre-market.service.js";

// Section 11 characterization: admin request list and admin request detail must
// keep returning the same renter, referral, agent-request and scope-lock
// presentation while the presentation logic is extracted from the service.
const requestedAt = new Date("2026-11-01T00:00:00.000Z");

const users: Record<string, any> = {
  "agent-free": { _id: "agent-free", fullName: "Free Agent", email: "free@example.invalid", phoneNumber: "111", role: "Agent", profileImageUrl: "https://img.example.invalid/free.png" },
  "agent-charge": { _id: "agent-charge", fullName: "Charge Agent", email: "charge@example.invalid", role: "Agent" },
  "agent-zero": { _id: "agent-zero", fullName: "Zero Agent", email: "zero@example.invalid", role: "Agent" },
  "agent-paid": { _id: "agent-paid", fullName: "Paid Agent", email: "paid@example.invalid", role: "Agent" },
  "agent-rejected": { _id: "agent-rejected", fullName: "Rejected Agent", email: "rejected@example.invalid", role: "Agent" },
  "default-agent": { _id: "default-agent", fullName: "Default Agent", email: "default@example.invalid", phoneNumber: null, referralCode: "DEFAULT" },
};
const profiles: Record<string, any> = {
  "agent-free": { userId: "agent-free", activationLink: "https://activate.example.invalid/free" },
  "referrer-agent": { userId: "referrer-agent", activationLink: "https://activate.example.invalid/referrer" },
  "agent-missing": { userId: "agent-missing", activationLink: "https://activate.example.invalid/missing" },
  "default-agent": { userId: "default-agent", activationLink: "https://activate.example.invalid/default" },
};

const renters: Record<string, any> = {
  "renter-agent": {
    _id: "renter-doc-agent",
    userId: { _id: "renter-agent", profileImageUrl: "https://img.example.invalid/renter.png" },
    fullName: "Agent Referred Renter",
    email: "agent-renter@example.invalid",
    phoneNumber: "222",
    registrationType: "agent_referral",
    referredByAgentId: { _id: "referrer-agent", fullName: "Referrer Agent", email: "referrer@example.invalid", phoneNumber: "333", referralCode: "AGENTREF" },
  },
  "renter-admin": {
    _id: "renter-doc-admin",
    userId: "renter-admin",
    fullName: "Admin Referred Renter",
    email: "admin-renter@example.invalid",
    registrationType: "admin_referral",
    referredByAdminId: { _id: "referrer-admin", name: "Referrer Admin", email: "admin@example.invalid", referralCode: "ADMINREF" },
  },
  "renter-normal": {
    _id: "renter-doc-normal",
    userId: "renter-normal",
    fullName: "Normal Renter",
    email: "normal@example.invalid",
  },
};

const requests: any[] = [
  { _id: "request-locked", requestId: "R-1", scope: "All Market", renterId: "renter-agent" },
  { _id: "request-admin", requestId: "R-2", scope: "Upcoming", renterId: "renter-admin" },
  { _id: "request-normal", requestId: "R-3", scope: "All Market", renterId: "renter-normal" },
  { _id: "request-orphan", requestId: "R-4", scope: "Upcoming", renterId: "renter-missing" },
];

const grants: any[] = [
  { _id: "g-free", preMarketRequestId: "request-locked", agentId: "agent-free", status: "free", representation_type: "renter_representation", scopeAtMatch: "All Market", payment: { amount: 0, currency: "USD" }, createdAt: requestedAt },
  { _id: "g-charge", preMarketRequestId: "request-locked", agentId: "agent-charge", status: "pending", adminDecision: { isFree: false }, payment: { amount: 50, currency: "USD", paymentStatus: "pending" }, createdAt: requestedAt },
  { _id: "g-zero", preMarketRequestId: "request-locked", agentId: "agent-zero", status: "pending", adminDecision: { isFree: false }, payment: { amount: 0, status: "pending", paymentStatus: "pending" }, createdAt: requestedAt },
  { _id: "g-missing", preMarketRequestId: "request-locked", agentId: "agent-missing", status: "approved", createdAt: requestedAt },
  { _id: "g-paid", preMarketRequestId: "request-normal", agentId: "agent-paid", status: "paid", representation_type: "renter_representation", scopeAtMatch: "Upcoming", payment: { amount: 75, currency: "EUR", paymentStatus: "succeeded" }, createdAt: requestedAt },
  { _id: "g-rejected", preMarketRequestId: "request-normal", agentId: "agent-rejected", status: "rejected", createdAt: requestedAt },
];

function harness() {
  const service = new PreMarketService() as any;
  service.preMarketRepository = {
    findAllForAdmin: vi.fn().mockResolvedValue({ data: requests, pagination: { page: 1, limit: 10, total: requests.length } }),
    findByIdForAdmin: vi.fn(async (id: string) => requests.find(request => request._id === id) ?? null),
  };
  service.renterRepository = {
    findRentersWithReferrersByUserIds: vi.fn(async (ids: string[]) => ids.map(id => renters[id]).filter(Boolean)),
    findRenterWithReferrer: vi.fn(async (id: string) => renters[id] ?? null),
  };
  service.grantAccessRepository = {
    findByPreMarketRequestIds: vi.fn(async (ids: string[]) => grants.filter(grant => ids.includes(grant.preMarketRequestId))),
    findByPreMarketRequestId: vi.fn(async (id: string) => grants.filter(grant => grant.preMarketRequestId === id.toString())),
  };
  service.userRepository = {
    findByIdsIncludingDeleted: vi.fn(async (ids: string[]) => ids.map(id => users[id]).filter(Boolean)),
    findById: vi.fn(async (id: string) => users[id] ?? null),
    findByEmail: vi.fn().mockResolvedValue(users["default-agent"]),
  };
  service.agentRepository = {
    findByUserIds: vi.fn(async (ids: string[]) => ids.map(id => profiles[id]).filter(Boolean)),
    findByUserId: vi.fn(async (id: string) => profiles[id] ?? null),
  };
  return service;
}

describe("admin request presentation characterization", () => {
  it("returns identical presentation from the admin list and admin detail paths", async () => {
    const service = harness();
    const list = await service.getAllRequestsForAdmin({ page: 1, limit: 10 });
    expect(list.pagination).toEqual({ page: 1, limit: 10, total: 4 });
    for (const item of list.data) {
      const detail = await harness().getRequestByIdForAdmin(item._id);
      expect(detail).toEqual(item);
    }
  });

  it("presents agent referral, charge display status, unknown agents and the scope lock", async () => {
    const item = await harness().getRequestByIdForAdmin("request-locked");
    expect(item.renterInfo).toEqual({
      renterId: "renter-doc-agent",
      fullName: "Agent Referred Renter",
      email: "agent-renter@example.invalid",
      phoneNumber: "222",
      profileImageUrl: "https://img.example.invalid/renter.png",
      registrationType: "agent_referral",
      referralInfo: {
        referrerId: "referrer-agent",
        referrerName: "Referrer Agent",
        activationLink: "https://activate.example.invalid/referrer",
        referrerEmail: "referrer@example.invalid",
        referrerPhoneNumber: "333",
        referralCode: "AGENTREF",
        referrerType: "AGENT",
      },
    });
    expect(item.agentRequestSummary).toEqual({ total: 4, approve: 1, pending: 3 });
    expect(item.agentRequests).toEqual([
      { _id: "g-free", agentId: "agent-free", status: "free", requestedAt, payment: { amount: 0, currency: "USD", status: "free" }, agent: { agentId: "agent-free", fullName: "Free Agent", email: "free@example.invalid", phoneNumber: "111", role: "Agent", activationLink: "https://activate.example.invalid/free", profileImageUrl: "https://img.example.invalid/free.png" } },
      { _id: "g-charge", agentId: "agent-charge", status: "pending", requestedAt, payment: { amount: 50, currency: "USD", status: "pending" }, agent: { agentId: "agent-charge", fullName: "Charge Agent", email: "charge@example.invalid", phoneNumber: undefined, role: "Agent", activationLink: null, profileImageUrl: undefined } },
      { _id: "g-zero", agentId: "agent-zero", status: "approved", requestedAt, payment: { amount: 0, currency: "USD", status: "pending" }, agent: { agentId: "agent-zero", fullName: "Zero Agent", email: "zero@example.invalid", phoneNumber: undefined, role: "Agent", activationLink: null, profileImageUrl: undefined } },
      { _id: "g-missing", agentId: "agent-missing", status: "approved", requestedAt, payment: undefined, agent: { agentId: "agent-missing", fullName: "Unknown Agent", email: "", phoneNumber: undefined, role: "Agent", activationLink: "https://activate.example.invalid/missing", profileImageUrl: undefined } },
    ]);
    expect(item.marketScopeSwitchLocked).toBe(true);
    expect(item.marketScopeSwitchLockedReason).toEqual(expect.any(String));
  });

  it("presents admin referral, default referral and missing renters", async () => {
    const service = harness();
    const admin = await service.getRequestByIdForAdmin("request-admin");
    expect(admin.renterInfo.referralInfo).toEqual({ referrerId: "referrer-admin", referrerName: "Referrer Admin", referrerEmail: "admin@example.invalid", referrerPhoneNumber: null, referralCode: "ADMINREF", referrerType: "ADMIN" });
    expect(admin.renterInfo.profileImageUrl).toBeNull();
    expect(admin.agentRequestSummary).toEqual({ total: 0, approve: 0, pending: 0 });
    expect(admin.agentRequests).toEqual([]);
    expect(admin.marketScopeSwitchLocked).toBe(false);
    expect(admin).not.toHaveProperty("marketScopeSwitchLockedReason");

    const normal = await service.getRequestByIdForAdmin("request-normal");
    expect(normal.renterInfo.registrationType).toBe("normal");
    expect(normal.renterInfo.referralInfo).toEqual({ referrerId: "default-agent", referrerName: "Default Agent", activationLink: "https://activate.example.invalid/default", referrerEmail: "default@example.invalid", referrerPhoneNumber: null, referralCode: "DEFAULT", referrerType: "AGENT" });
    expect(normal.agentRequestSummary).toEqual({ total: 2, approve: 1, pending: 0 });
    expect(normal.agentRequests.map((record: any) => [record.status, record.payment])).toEqual([["paid", { amount: 75, currency: "EUR", status: "succeeded" }], ["rejected", undefined]]);
    expect(normal.marketScopeSwitchLocked).toBe(false);

    const orphan = await service.getRequestByIdForAdmin("request-orphan");
    expect(orphan.renterInfo).toEqual({ renterId: "", fullName: "Unknown renter", email: "", registrationType: "normal" });
  });

  it("keeps batched lookups for the list path", async () => {
    const service = harness();
    await service.getAllRequestsForAdmin({ page: 1, limit: 10 });
    expect(service.renterRepository.findRentersWithReferrersByUserIds).toHaveBeenCalledTimes(1);
    expect(service.grantAccessRepository.findByPreMarketRequestIds).toHaveBeenCalledTimes(1);
    expect(service.userRepository.findByIdsIncludingDeleted).toHaveBeenCalledTimes(1);
    expect(service.agentRepository.findByUserIds).toHaveBeenCalledTimes(1);
    expect(service.grantAccessRepository.findByPreMarketRequestId).not.toHaveBeenCalled();
    expect(service.renterRepository.findRenterWithReferrer).not.toHaveBeenCalled();
  });

  it("rejects an unknown admin request id", async () => {
    await expect(harness().getRequestByIdForAdmin("missing")).rejects.toThrow("Pre-market request not found");
  });
});
