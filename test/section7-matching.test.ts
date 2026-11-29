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
