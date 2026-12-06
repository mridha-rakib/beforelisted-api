import { describe, expect, it, vi } from "vitest";

import { logger } from "../src/middlewares/pino-logger.js";
import { EmailService } from "../src/services/email.service.js";

function fixture() {
  const service = Object.create(EmailService.prototype) as any;
  service.config = { brandColor: "#1890FF", maxRetries: 1 };
  service.sendEmail = vi.fn().mockResolvedValue({ success: true });
  return service;
}

describe("Section 9 email entry points", () => {
  it.each([
    [true, false, "Referral agreement (Facilitator &amp; Registered Agent).", "63209bf0-c15c-4579-9273-ff2732dae1f8"],
    [false, true, "Referral agreement (Registered Agent).", "a27e96a6-826e-48e5-8af6-bc0a99294cff"],
  ])("uses the documented single-agreement label", async (registeredTuval, matchedTuval, label, id) => {
    const service = fixture();
    await service.sendMatchReferralAcknowledgmentToMatchingAgent({
      to: "match@example.invalid", 
      matchedAgentName: "Casey Closing", 
      renterFullName: "Riley Renter",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      requestRepresentedByTuvalMor: registeredTuval, 
      matchedAgentIsTuvalMor: matchedTuval, 
      referralScope: "Upcoming",
      referralRegisteredAgentName: "Alex Referrer", 
      referralMatchedAgentName: "Casey Closing",
      referralRegisteredAgentIsTuval: registeredTuval, 
      referralIsOwnRenter: false,
    });
    const html = service.sendEmail.mock.calls[0][0].html;
    expect(html).toContain(label);
    expect(html).toContain(id);
  });

  it("preserves Template 16 recipients, labels and plain URL parameters", async () => {
    const service = fixture();
    await service.sendMatchReferralAcknowledgmentToMatchingAgent({
      to: "match@example.invalid", 
      matchedAgentName: "Casey Closing", 
      renterFullName: "Riley Renter",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      requestRepresentedByTuvalMor: false, 
      matchedAgentIsTuvalMor: false, 
      referralScope: "All Market",
      referralRegisteredAgentName: "Alex Referrer", 
      referralMatchedAgentName: "Casey Closing",
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: false, 
      cc: ["admin@example.invalid"],
    });
    const options = service.sendEmail.mock.calls[0][0];
    expect(options.to.email).toBe("match@example.invalid");
    expect(options.cc).toEqual(["admin@example.invalid"]);
    expect(options.replyTo).toBe("support@beforelisted.com");
    expect(options.subject).toBe("Match Referral Acknowledgment | BeforeListed™");
    expect(options.html).toContain("Referral agreement (Registered Agent)");
    expect(options.html).toContain("Referral agreement (Facilitator)");
    expect(options.html).toContain("7eb073a6-793a-4053-b8d8-9eee9922cbb9");
    expect(options.html).toContain("798fdc0e-258c-4291-9cc2-395de73e3c8b");
    expect(options.html).toContain("ClosingAgentName=Casey+Closing");
    expect(options.html).not.toContain("9b3a6921-6388-4263-b18d-ba9a16b5bdc5");
  });

  it.each([
    ["Upcoming", "f2c8be2c-5f28-418b-9d5a-252427908f7f"],
    ["All Market", "798fdc0e-258c-4291-9cc2-395de73e3c8b"],
  ])("sends both Template 16 links for %s", async (scope, facilitatorId) => {
    const service = fixture();
    const result = await service.sendMatchReferralAcknowledgmentToMatchingAgent({
      to: "match@example.invalid", 
      matchedAgentName: "Casey Closing", 
      renterFullName: "Riley Renter",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      matchedAgentIsTuvalMor: false, 
      referralScope: scope, 
      referralRegisteredAgentName: "Alex Referrer",
      referralMatchedAgentName: "Casey Closing", 
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: false,
    });
    expect(result).toMatchObject({ success: true, referralStatus: "included" });
    const html = service.sendEmail.mock.calls[0][0].html;
    expect(html).toContain("7eb073a6-793a-4053-b8d8-9eee9922cbb9");
    expect(html).toContain(facilitatorId);
  });

  it("does not send Template 16 when registered-agent identity is unknown", async () => {
    const service = fixture();
    const errorLog = vi.spyOn(logger, "error");
    const result = await service.sendMatchReferralAcknowledgmentToMatchingAgent({
      to: "match@example.invalid", 
      matchedAgentName: "Casey Closing", 
      renterFullName: "Riley Renter",
      registeredAgentFullName: "Agent", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      matchedAgentIsTuvalMor: false, 
      referralScope: "Upcoming", 
      referralMatchedAgentName: "Casey Closing",
    });
    expect(service.sendEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({ success: false, attempt: 0, referralStatus: "unresolved", referralErrorCode: "MISSING_REGISTERED_AGENT_IDENTITY" });
    expect(errorLog).toHaveBeenCalledWith(expect.objectContaining({ templateType: "MATCH_REFERRAL_ACKNOWLEDGMENT", code: "MISSING_REGISTERED_AGENT_IDENTITY" }), expect.stringContaining("not sent"));
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("match@example.invalid");
    errorLog.mockRestore();
  });

  it.each([
    [{ referralRegisteredAgentName: "" }, "MISSING_REGISTERED_AGENT_NAME"],
    [{ referralMatchedAgentName: "" }, "MISSING_CLOSING_AGENT_NAME"],
    [{ renterFullName: "" }, "MISSING_RENTER_NAME"],
  ])("fails closed when a required referral field is missing", async (missing, code) => {
    const service = fixture();
    const result = await service.sendMatchReferralAcknowledgmentToMatchingAgent({
      to: "match@example.invalid", 
      matchedAgentName: "Casey Closing", 
      renterFullName: "Riley Renter",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      matchedAgentIsTuvalMor: false, 
      referralScope: "Upcoming", 
      referralRegisteredAgentName: "Alex Referrer",
      referralMatchedAgentName: "Casey Closing", 
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: false,
      ...missing,
    });
    expect(result).toMatchObject({ success: false, attempt: 0, referralErrorCode: code });
    expect(service.sendEmail).not.toHaveBeenCalled();
  });

  it("does not send Template 29 when its registered agent name is missing", async () => {
    const service = fixture();
    const result = await service.sendOwnerRepresentationMatchReferralAcknowledgment({
      to: "registered@example.invalid", 
      registeredAgentFirstName: "Alex", 
      renterFullName: "Riley Renter", 
      requestId: "SYNTHETIC",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      matchedAgentFullName: "Casey Owner", 
      matchedAgentTitle: "Agent", 
      matchedAgentBrokerage: "Example",
      matchedAgentEmail: "owner@example.invalid", 
      matchedAgentPhoneNumber: "5550100", 
      requestRepresentedByTuvalMor: false,
      referralScope: "Upcoming", 
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: false,
    });
    expect(result).toMatchObject({ success: false, attempt: 0, referralErrorCode: "MISSING_REGISTERED_AGENT_NAME" });
    expect(service.sendEmail).not.toHaveBeenCalled();
  });

  it("preserves Template 29 recipients and uses the registered agent for ClosingAgentName", async () => {
    const service = fixture();
    const result = await service.sendOwnerRepresentationMatchReferralAcknowledgment({
      to: "registered@example.invalid", 
      registeredAgentFirstName: "Alex", 
      renterFullName: "Riley Renter", 
      requestId: "SYNTHETIC",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      matchedAgentFullName: "Casey Owner", 
      matchedAgentTitle: "Agent", 
      matchedAgentBrokerage: "Example",
      matchedAgentEmail: "owner@example.invalid", 
      matchedAgentPhoneNumber: "5550100",
      requestRepresentedByTuvalMor: false, 
      referralScope: "Upcoming", 
      referralRegisteredAgentName: "Alex Referrer",
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: false, 
      cc: ["owner@example.invalid", "admin@example.invalid"],
    });
    const options = service.sendEmail.mock.calls[0][0];
    expect(options.to.email).toBe("registered@example.invalid");
    expect(options.cc).toEqual(["owner@example.invalid", "admin@example.invalid"]);
    expect(options.replyTo).toBe("support@beforelisted.com");
    expect(options.subject).toBe("Owner Rep Selected on Your Renter - Review Now | BeforeListed™");
    expect(options.html).toContain("Referral agreement (Facilitator).");
    expect(options.html).toContain("ClosingAgentName=Alex+Referrer");
    expect(options.html).not.toContain("ClosingAgentName=Casey+Owner");
    expect(options.html).not.toContain("7d64af5b-efbb-43d9-ba13-661821a32c88");
    expect(result).toMatchObject({ success: true, referralStatus: "included" });
  });

  it("omits Template 29's agreement section for unlisted All Market owner representation", async () => {
    const service = fixture();
    const result = await service.sendOwnerRepresentationMatchReferralAcknowledgment({
      to: "registered@example.invalid", 
      registeredAgentFirstName: "Alex", 
      renterFullName: "Riley Renter", 
      requestId: "SYNTHETIC",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      matchedAgentFullName: "Casey Owner", 
      matchedAgentTitle: "Agent", 
      matchedAgentBrokerage: "Example",
      matchedAgentEmail: "owner@example.invalid", 
      matchedAgentPhoneNumber: "5550100",
      requestRepresentedByTuvalMor: false, 
      referralScope: "All Market", 
      referralRegisteredAgentName: "Alex Referrer", 
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: false,
    });
    expect(service.sendEmail.mock.calls[0][0].html).not.toContain("Referral agreement (Facilitator).");
    expect(service.sendEmail.mock.calls[0][0].html).not.toContain("PowerFormId=");
    expect(result).toMatchObject({ success: true, referralStatus: "not_applicable" });
  });

  it("omits a referral link for an owner-side match on the agent's own renter", async () => {
    const service = fixture();
    await service.sendOwnerRepresentationMatchReferralAcknowledgment({
      to: "registered@example.invalid", 
      registeredAgentFirstName: "Alex", 
      renterFullName: "Riley Renter", 
      requestId: "SYNTHETIC",
      registeredAgentFullName: "Alex Referrer", 
      registeredAgentTitle: "Agent", 
      registeredAgentBrokerage: "Example",
      matchedAgentFullName: "Alex Referrer", 
      matchedAgentTitle: "Agent", 
      matchedAgentBrokerage: "Example",
      matchedAgentEmail: "registered@example.invalid", 
      matchedAgentPhoneNumber: "5550100", 
      requestRepresentedByTuvalMor: false,
      referralScope: "Upcoming", 
      referralRegisteredAgentName: "Alex Referrer", 
      referralRegisteredAgentIsTuval: false, 
      referralIsOwnRenter: true,
    });
    expect(service.sendEmail.mock.calls[0][0].html).not.toContain("PowerFormId=");
  });
});
