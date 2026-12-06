import { describe, expect, it, vi } from "vitest";

import { GrantAccessService } from "../src/modules/grant-access/grant-access.service.js";
import { PreMarketService } from "../src/modules/pre-market/pre-market.service.js";

describe("Section 7 matching boundaries", () => {
  it("filters match candidates by persisted renter ownership before pagination, excluding shared and unknown renters", async () => {
    const service = new PreMarketService() as any;
    const candidates = [
      { _id: "own", renterId: "renter-own", referralAgentId: "other-agent" },
      { _id: "shared", renterId: "renter-other", referralAgentId: "agent-a" },
      { _id: "unknown", renterId: "renter-missing", referralAgentId: "agent-a" },
    ];
    service.agentRepository = { findByUserId: vi.fn().mockResolvedValue({ hasGrantAccess: true }) };
    service.buildRequestVisibilityFilterForAgent = vi.fn().mockResolvedValue({});
    service.buildAgentVisibilityFilter = vi.fn().mockReturnValue({});
    service.buildAgentArchiveExclusionFilter = vi.fn().mockReturnValue({});
    service.mergeFilters = vi.fn().mockReturnValue({});
    service.preMarketRepository = { findAllForMatchSearch: vi.fn().mockResolvedValue(candidates) };
    service.renterRepository = {
      findRentersByAgent: vi.fn(async (id: string) => id === "agent-a" ? [{ userId: "renter-own" }] : [{ userId: "renter-other" }]),
    };
    const stop = new Error("stop after candidate selection");
    const capture = vi.fn().mockRejectedValue(stop);
    service.grantAccessRepository = {
      findByAgentIdAndRequestIds: capture,
      findByPreMarketRequestIds: vi.fn().mockResolvedValue([]),
    };

    await expect(service.searchApartmentMatchesForAgent("agent-a", {}, { page: 1, limit: 1, directRenters: true })).rejects.toBe(stop);
    expect(capture).toHaveBeenLastCalledWith("agent-a", ["own"]);
    await expect(service.searchApartmentMatchesForAgent("agent-b", {}, { page: 1, limit: 1, directRenters: true })).rejects.toBe(stop);
    expect(capture).toHaveBeenLastCalledWith("agent-b", ["shared"]);
    await expect(service.searchApartmentMatchesForAgent("agent-a", {}, { page: 1, limit: 1, directRenters: false })).rejects.toBe(stop);
    expect(capture).toHaveBeenLastCalledWith("agent-a", ["own", "shared", "unknown"]);
  });

  it("applies the clarified Direct Renters rule from the persisted registered agent, never from sharing scope", async () => {
    // Clarified by the client on 1 December 2026: Direct Renters keeps the
    // agent's own registered renters (private or shared, any scope) and
    // excludes other agents' renters even when they are shared with this agent.
    const service = new PreMarketService() as any;
    const candidates = [
      { _id: "own-private", renterId: "renter-a1", scope: "Upcoming", visibility: "PRIVATE" },
      { _id: "own-upcoming-shared", renterId: "renter-a2", scope: "Upcoming", visibility: "SHARED" },
      { _id: "own-all-market-shared", renterId: "renter-a3", scope: "All Market", visibility: "SHARED" },
      { _id: "other-upcoming-shared", renterId: "renter-b1", scope: "Upcoming", visibility: "SHARED", referralAgentId: "agent-a" },
      { _id: "other-all-market-shared", renterId: "renter-b2", scope: "All Market", visibility: "SHARED", referralAgentId: "agent-a" },
      { _id: "unassigned", renterId: "renter-none", scope: "Upcoming", visibility: "SHARED" },
    ];
    service.agentRepository = { findByUserId: vi.fn().mockResolvedValue({ hasGrantAccess: true }) };
    service.buildRequestVisibilityFilterForAgent = vi.fn().mockResolvedValue({});
    service.buildAgentVisibilityFilter = vi.fn().mockReturnValue({});
    service.buildAgentArchiveExclusionFilter = vi.fn().mockReturnValue({});
    service.mergeFilters = vi.fn().mockReturnValue({});
    const findAllForMatchSearch = vi.fn().mockResolvedValue(candidates);
    service.preMarketRepository = { findAllForMatchSearch };
    service.renterRepository = {
      findRentersByAgent: vi.fn(async (id: string) => id === "agent-a"
        ? [{ userId: "renter-a1" }, { userId: "renter-a2" }, { userId: "renter-a3" }]
        : [{ userId: "renter-b1" }, { userId: "renter-b2" }]),
    };
    const stop = new Error("stop after candidate selection");
    const capture = vi.fn().mockRejectedValue(stop);
    service.grantAccessRepository = { findByAgentIdAndRequestIds: capture, findByPreMarketRequestIds: vi.fn().mockResolvedValue([]) };

    await expect(service.searchApartmentMatchesForAgent("agent-a", {}, { page: 1, limit: 10, directRenters: true })).rejects.toBe(stop);
    expect(capture).toHaveBeenLastCalledWith("agent-a", ["own-private", "own-upcoming-shared", "own-all-market-shared"]);
    await expect(service.searchApartmentMatchesForAgent("agent-a", {}, { page: 1, limit: 10, directRenters: false })).rejects.toBe(stop);
    expect(capture).toHaveBeenLastCalledWith("agent-a", candidates.map(item => item._id));
    // The same eligibility filters apply with or without Direct Renters.
    expect(findAllForMatchSearch.mock.calls[0]).toEqual(findAllForMatchSearch.mock.calls[1]);
  });

  it("rejects a manually constructed direct owner match for All Market before writes", async () => {
    const service = new PreMarketService() as any;
    service.agentRepository = { findByUserId: vi.fn().mockResolvedValue({ hasGrantAccess: true }) };
    service.preMarketRepository = { findByIdWithActivationStatus: vi.fn().mockResolvedValue({ scope: "All Market", isActive: true }) };
    await expect(service.matchRequestForAgent("agent", "request", "owner_representation")).rejects.toThrow("All Market requests only allow renter representation");
  });

  it("rejects a manually constructed grant-access owner match for All Market before writes", async () => {
    const service = new GrantAccessService() as any;
    const write = vi.fn();
    service.preMarketRepository = { findByIdWithActivationStatus: vi.fn().mockResolvedValue({ scope: "All Market", isActive: true }), addOwnerRepresentationMatch: write };
    await expect(service.requestAccess("agent", "request", "owner_representation", undefined, "Talk to Renter First")).rejects.toThrow("All Market requests only allow renter representation");
    expect(write).not.toHaveBeenCalled();
  });
});
