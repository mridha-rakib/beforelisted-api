import { beforeEach, describe, expect, it, vi } from "vitest";

import { logger } from "../src/middlewares/pino-logger.js";
import { PreMarketService } from "../src/modules/pre-market/pre-market.service.js";
import { emailService } from "../src/services/email.service.js";

vi.mock("../src/services/email.service.js", () => ({
  emailService: {
    sendRenterOpportunityFoundByRegisteredAgent: vi.fn().mockResolvedValue({ success: true }),
    sendRenterOpportunityFoundByOtherAgent: vi.fn().mockResolvedValue({ success: true }),
    sendMatchReferralAcknowledgmentToMatchingAgent: vi.fn().mockResolvedValue({ success: true }),
    sendOwnerRepresentationMatchReferralAcknowledgment: vi.fn().mockResolvedValue({ success: true }),
  },
}));

const registeredId = "507f1f77bcf86cd799439101";
const matchedId = "507f1f77bcf86cd799439102";
const registered = { _id: registeredId, fullName: "Alex Referrer", email: "registered@example.invalid" };
const matched = { _id: matchedId, fullName: "Casey Closing", email: "matching@example.invalid" };
const request = { _id: "507f1f77bcf86cd799439103", renterId: "renter-1", requestId: "SYNTHETIC", scope: "Upcoming", locations: [] };

function fixture() {
  const service = Object.create(PreMarketService.prototype) as any;
  Object.assign(service, {
    renterRepository: { findRenterWithReferrer: vi.fn().mockResolvedValue({ userId: "renter-1", fullName: "Riley Renter", email: "renter@example.invalid", registrationType: "agent_referral", referredByAgentId: registered }) },
    userRepository: { findById: vi.fn(async id => id === registeredId ? registered : matched) },
    agentRepository: { findByUserId: vi.fn().mockResolvedValue({ title: "Agent", brokerageName: "Example" }) },
    resolveRegisteredAgentIdForRequest: vi.fn().mockResolvedValue(registeredId),
    getArchiveAgentInfo: vi.fn().mockResolvedValue({ id: registeredId, fullName: registered.fullName, email: registered.email, title: "Agent", brokerage: "Example" }),
    createRenterNotification: vi.fn().mockResolvedValue(undefined),
    shouldDisplayMatchedScopeForRequest: vi.fn().mockResolvedValue(false),
  });
  return service;
}

beforeEach(() => vi.clearAllMocks());

describe("Section 9 matching notification entry points", () => {
  it("passes actual request scope and confirmed agent facts to Template 16", async () => {
    const service = fixture();
    await service.notifyRenterAboutMatchedOpportunity(matchedId, request, "grant-synthetic");
    expect(emailService.sendMatchReferralAcknowledgmentToMatchingAgent).toHaveBeenCalledWith(expect.objectContaining({
      to: matched.email, 
      referralScope: "Upcoming", 
      referralRegisteredAgentName: registered.fullName,
      referralMatchedAgentName: matched.fullName, 
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: false,
    }));
  });

  it("passes the actual registered agent and original scope to Template 29", async () => {
    const service = fixture();
    await service.notifyRegisteredAgentAboutOwnerRepresentationMatch(matchedId, request);
    expect(emailService.sendOwnerRepresentationMatchReferralAcknowledgment).toHaveBeenCalledWith(expect.objectContaining({
      to: registered.email, 
      matchedAgentFullName: matched.fullName, 
      referralScope: "Upcoming",
      referralRegisteredAgentName: registered.fullName, 
      referralRegisteredAgentIsTuval: false,
      cc: expect.arrayContaining([matched.email]),
    }));
  });

  it("does not fabricate agreement facts when the registered agent cannot be loaded", async () => {
    const service = fixture();
    service.userRepository.findById.mockImplementation(async (id: string) => id === matchedId ? matched : null);
    await service.notifyRegisteredAgentAboutOwnerRepresentationMatch(matchedId, request);
    expect(emailService.sendOwnerRepresentationMatchReferralAcknowledgment).toHaveBeenCalledWith(expect.objectContaining({
      referralRegisteredAgentName: undefined, 
      referralRegisteredAgentIsTuval: undefined,
    }));
  });

  it("leaves renter-match agreement facts unresolved if the registered agent lookup fails", async () => {
    const service = fixture();
    let registeredLookups = 0;
    service.userRepository.findById.mockImplementation(async (id: string) => {
      if (id === registeredId && ++registeredLookups > 1)
        throw new Error("synthetic lookup failure");
      return id === registeredId ? registered : matched;
    });
    await service.notifyRenterAboutMatchedOpportunity(matchedId, request, "grant-synthetic");
    expect(emailService.sendMatchReferralAcknowledgmentToMatchingAgent).toHaveBeenCalledWith(expect.objectContaining({
      referralRegisteredAgentName: undefined, 
      referralRegisteredAgentIsTuval: undefined, 
      referralIsOwnRenter: false,
    }));
  });

  it("does not infer a registered agent from the display default when references are absent", async () => {
    const service = fixture();
    service.renterRepository.findRenterWithReferrer.mockResolvedValue({ userId: "renter-1", fullName: "Riley Renter", email: "renter@example.invalid", registrationType: "normal" });
    await service.notifyRenterAboutMatchedOpportunity(matchedId, request, "grant-synthetic");
    expect(emailService.sendMatchReferralAcknowledgmentToMatchingAgent).toHaveBeenCalledWith(expect.objectContaining({
      referralRegisteredAgentName: undefined, 
      referralRegisteredAgentIsTuval: undefined, 
      referralIsOwnRenter: undefined,
    }));
  });

  it("reports a failed referral notification without throwing from the completed match", async () => {
    const service = fixture();
    vi.mocked(emailService.sendMatchReferralAcknowledgmentToMatchingAgent).mockResolvedValueOnce({ success: false, referralErrorCode: "MISSING_REGISTERED_AGENT_NAME" } as never);
    const errorLog = vi.spyOn(logger, "error");
    try {
      await expect(service.notifyRenterAboutMatchedOpportunity(matchedId, request, "grant-synthetic")).resolves.toBeUndefined();
      expect(errorLog).toHaveBeenCalledWith(expect.objectContaining({ requestId: request._id, code: "MISSING_REGISTERED_AGENT_NAME" }), "Renter referral notification not completed");
    }
    finally { errorLog.mockRestore(); }
  });

  it("reports an initial owner registered-agent lookup exception without sending the referral", async () => {
    const service = fixture();
    service.resolveRegisteredAgentIdForRequest.mockRejectedValue(new Error("sensitive lookup detail"));
    const errorLog = vi.spyOn(logger, "error");
    try {
      await expect(service.notifyRegisteredAgentAboutOwnerRepresentationMatch(matchedId, request)).resolves.toBeUndefined();
      expect(emailService.sendOwnerRepresentationMatchReferralAcknowledgment).not.toHaveBeenCalled();
      expect(errorLog).toHaveBeenCalledWith(expect.objectContaining({ code: "MISSING_REGISTERED_AGENT_IDENTITY" }), "Owner referral notification not completed");
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain("sensitive lookup detail");
    }
    finally { errorLog.mockRestore(); }
  });
});
