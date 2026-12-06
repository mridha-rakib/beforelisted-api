import { describe, expect, it } from "vitest";

import { resolveReferralAgreement, resolveReferralDecision } from "../src/services/referral-powerform.js";

const common = { representation: "renter" as const, registeredAgentName: "Alex Referrer", matchedAgentName: "Casey Closing", renterName: "Riley Renter", isOwnRenter: false };
const base = "https://www.docusign.net/Member/PowerFormSigning.aspx";

function expectLink(value: string, id: string, fields: Record<string, string>) {
  const url = new URL(value);
  expect(`${url.origin}${url.pathname}`).toBe(base);
  expect(Object.fromEntries(url.searchParams.entries())).toEqual({ PowerFormId: id, env: "na1", acct: "2fa1c66f-6e37-4041-962b-95d8532ef250", v: "2", ...fields });
  expect(value).toContain("+Renter");
  expect(value).not.toContain("%20");
}

describe("Section 9 referral agreements", () => {
  it.each([
    ["Upcoming", "63209bf0-c15c-4579-9273-ff2732dae1f8"],
    ["All Market", "3759eafe-de23-4828-a939-710b068e1ea4"],
  ])("selects the %s Tuval-registered agreement", (scope, id) => {
    const result = resolveReferralAgreement({ ...common, scope, registeredAgentIsTuval: true, matchedAgentIsTuval: false });
    expect(result?.variant).toBe("16A");
    if (result?.variant !== "16A") 
      throw new Error("Expected agreement 16A");
    expectLink(result.facilitatorRegisteredLink, id, { ClosingAgentName: "Casey Closing", RenterName: "Riley Renter" });
  });

  it.each([
    ["Upcoming", "f2c8be2c-5f28-418b-9d5a-252427908f7f"],
    ["All Market", "798fdc0e-258c-4291-9cc2-395de73e3c8b"],
  ])("selects both %s non-Tuval agreements", (scope, facilitatorId) => {
    const result = resolveReferralAgreement({ ...common, scope, registeredAgentIsTuval: false, matchedAgentIsTuval: false });
    expect(result?.variant).toBe("16B");
    if (result?.variant !== "16B") 
      throw new Error("Expected agreement 16B");
    expectLink(result.registeredAgentLink, "7eb073a6-793a-4053-b8d8-9eee9922cbb9", { ReferringAgentName: "Alex Referrer", ClosingAgentName: "Casey Closing", RenterName: "Riley Renter" });
    expectLink(result.facilitatorLink, facilitatorId, { ClosingAgentName: "Casey Closing", RenterName: "Riley Renter" });
  });

  it("uses the registered agent, not the owner-side agent, for scenario 5", () => {
    const result = resolveReferralAgreement({ ...common, representation: "owner", scope: "Upcoming", registeredAgentIsTuval: false });
    expect(result?.variant).toBe("29");
    if (result?.variant !== "29") 
      throw new Error("Expected agreement 29");
    expectLink(result.facilitatorLink, "f2c8be2c-5f28-418b-9d5a-252427908f7f", { ClosingAgentName: "Alex Referrer", RenterName: "Riley Renter" });
    expect(result.facilitatorLink).not.toContain("Casey");
  });

  it.each(["Upcoming", "All Market"])("selects the Tuval-closing agreement for %s", (scope) => {
    const result = resolveReferralAgreement({ ...common, scope, registeredAgentIsTuval: false, matchedAgentIsTuval: true });
    expect(result?.variant).toBe("16C");
    if (result?.variant !== "16C") 
      throw new Error("Expected agreement 16C");
    expectLink(result.registeredAgentLink, "a27e96a6-826e-48e5-8af6-bc0a99294cff", { ReferringAgentName: "Alex Referrer", RenterName: "Riley Renter" });
  });

  it("encodes reserved characters safely while using plus for spaces", () => {
    const result = resolveReferralAgreement({ ...common, renterName: "Riley & Co", scope: "Upcoming", registeredAgentIsTuval: true, matchedAgentIsTuval: false });
    expect(result?.variant).toBe("16A");
    if (result?.variant !== "16A") 
      throw new Error("Expected agreement 16A");
    expect(result.facilitatorRegisteredLink).toContain("RenterName=Riley+%26+Co");
  });

  it.each([
    { ...common, scope: "Upcoming", registeredAgentIsTuval: true, matchedAgentIsTuval: true },
    { ...common, scope: "Upcoming", registeredAgentIsTuval: false, matchedAgentIsTuval: false, isOwnRenter: true },
    { ...common, scope: "Unknown", registeredAgentIsTuval: false, matchedAgentIsTuval: false },
    { ...common, scope: "Upcoming", matchedAgentIsTuval: false },
    { ...common, scope: "Upcoming", registeredAgentIsTuval: false, matchedAgentIsTuval: false, registeredAgentName: "" },
    { ...common, representation: "owner" as const, scope: "All Market", registeredAgentIsTuval: false },
    { ...common, representation: "owner" as const, scope: "Upcoming", registeredAgentIsTuval: true },
    { ...common, representation: "owner" as const, scope: "Upcoming", registeredAgentIsTuval: false, isOwnRenter: true },
  ])("does not generate links for unsupported or incomplete facts", (input) => {
    expect(resolveReferralAgreement(input)).toBeUndefined();
  });

  it("distinguishes missing referral facts from a known unlisted scenario", () => {
    expect(resolveReferralDecision({ ...common, scope: "Upcoming", matchedAgentIsTuval: false }).status).toBe("unresolved");
    expect(resolveReferralDecision({ ...common, scope: "Upcoming", registeredAgentIsTuval: false, matchedAgentIsTuval: false, isOwnRenter: true }).status).toBe("not_applicable");
    expect(resolveReferralDecision({ ...common, representation: "owner", scope: "All Market", registeredAgentIsTuval: false }).status).toBe("not_applicable");
  });

  it("requires only the form fields used by scenarios 1 and 6", () => {
    const one = resolveReferralDecision({ ...common, registeredAgentName: undefined, scope: "Upcoming", registeredAgentIsTuval: true, matchedAgentIsTuval: false });
    const six = resolveReferralDecision({ ...common, matchedAgentName: undefined, scope: "Upcoming", registeredAgentIsTuval: false, matchedAgentIsTuval: true });
    expect(one.status).toBe("included");
    expect(six.status).toBe("included");
  });

  it.each([
    [{ registeredAgentIsTuval: undefined }, "MISSING_REGISTERED_AGENT_IDENTITY"],
    [{ registeredAgentName: "" }, "MISSING_REGISTERED_AGENT_NAME"],
    [{ matchedAgentIsTuval: undefined }, "MISSING_CLOSING_AGENT_IDENTITY"],
    [{ matchedAgentName: "" }, "MISSING_CLOSING_AGENT_NAME"],
    [{ renterName: "" }, "MISSING_RENTER_NAME"],
  ])("reports the missing required fact", (missing, reason) => {
    const decision = resolveReferralDecision({ ...common, scope: "Upcoming", registeredAgentIsTuval: false, matchedAgentIsTuval: false, ...missing });
    expect(decision).toEqual({ status: "unresolved", reason });
  });
});
