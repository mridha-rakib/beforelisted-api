export type ReferralPowerFormInput = {
  representation: "renter" | "owner";
  scope?: string;
  registeredAgentIsTuval?: boolean;
  matchedAgentIsTuval?: boolean;
  isOwnRenter?: boolean;
  registeredAgentName?: string;
  matchedAgentName?: string;
  renterName?: string;
};

export type ReferralAgreement
  = | { variant: "16A"; facilitatorRegisteredLink: string }
    | { variant: "16B"; registeredAgentLink: string; facilitatorLink: string }
    | { variant: "16C"; registeredAgentLink: string }
    | { variant: "29"; facilitatorLink: string };

export type ReferralDecision
  = | { status: "included"; agreement: ReferralAgreement }
    | { status: "not_applicable" }
    | { status: "unresolved"; reason: ReferralFailureReason };

export type ReferralFailureReason
  = | "MISSING_OR_INVALID_REQUEST_SCOPE"
    | "MISSING_REGISTERED_AGENT_IDENTITY"
    | "MISSING_REGISTERED_AGENT_NAME"
    | "MISSING_CLOSING_AGENT_IDENTITY"
    | "MISSING_CLOSING_AGENT_NAME"
    | "MISSING_RENTER_NAME"
    | "CONFLICTING_REGISTERED_AGENT_IDENTITY";

const powerForms = {
  upcomingTuvalRegistered: "63209bf0-c15c-4579-9273-ff2732dae1f8",
  allMarketTuvalRegistered: "3759eafe-de23-4828-a939-710b068e1ea4",
  registeredAgent: "7eb073a6-793a-4053-b8d8-9eee9922cbb9",
  upcomingFacilitator: "f2c8be2c-5f28-418b-9d5a-252427908f7f",
  allMarketFacilitator: "798fdc0e-258c-4291-9cc2-395de73e3c8b",
  tuvalClosing: "a27e96a6-826e-48e5-8af6-bc0a99294cff",
} as const;

function link(id: string, fields: Record<string, string>): string {
  const query = new URLSearchParams({ PowerFormId: id, env: "na1", acct: "2fa1c66f-6e37-4041-962b-95d8532ef250", v: "2", ...fields });
  return `https://www.docusign.net/Member/PowerFormSigning.aspx?${query.toString()}`;
}

/** Return no agreement unless the facts identify one of the six approved cases. */
export function resolveReferralAgreement(input: ReferralPowerFormInput): ReferralAgreement | undefined {
  if (input.scope !== "Upcoming" && input.scope !== "All Market")
    return undefined;
  const renter = input.renterName?.trim();
  const registered = input.registeredAgentName?.trim();
  const matched = input.matchedAgentName?.trim();
  if (!renter || typeof input.registeredAgentIsTuval !== "boolean")
    return undefined;

  if (input.representation === "owner") {
    if (input.scope !== "Upcoming" || input.registeredAgentIsTuval || input.isOwnRenter !== false || !registered)
      return undefined;
    return { variant: "29", facilitatorLink: link(powerForms.upcomingFacilitator, { ClosingAgentName: registered, RenterName: renter }) };
  }

  if (input.representation !== "renter" || input.isOwnRenter !== false || typeof input.matchedAgentIsTuval !== "boolean")
    return undefined;
  if (input.registeredAgentIsTuval) {
    if (input.matchedAgentIsTuval || !matched)
      return undefined;
    return { variant: "16A", facilitatorRegisteredLink: link(input.scope === "Upcoming" ? powerForms.upcomingTuvalRegistered : powerForms.allMarketTuvalRegistered, { ClosingAgentName: matched, RenterName: renter }) };
  }
  if (!registered)
    return undefined;
  if (input.matchedAgentIsTuval)
    return { variant: "16C", registeredAgentLink: link(powerForms.tuvalClosing, { ReferringAgentName: registered, RenterName: renter }) };
  if (!matched)
    return undefined;
  return {
    variant: "16B",
    registeredAgentLink: link(powerForms.registeredAgent, { ReferringAgentName: registered, ClosingAgentName: matched, RenterName: renter }),
    facilitatorLink: link(input.scope === "Upcoming" ? powerForms.upcomingFacilitator : powerForms.allMarketFacilitator, { ClosingAgentName: matched, RenterName: renter }),
  };
}

/** Separate known non-applicable scenarios from facts that require review. */
export function resolveReferralDecision(input: ReferralPowerFormInput): ReferralDecision {
  const agreement = resolveReferralAgreement(input);
  if (agreement)
    return { status: "included", agreement };
  if (input.isOwnRenter === true)
    return { status: "not_applicable" };
  if (input.representation === "owner" && (input.scope === "All Market" || input.registeredAgentIsTuval === true))
    return { status: "not_applicable" };
  if (input.representation === "renter" && input.registeredAgentIsTuval === true && input.matchedAgentIsTuval === true)
    return { status: "not_applicable" };
  if (input.scope !== "Upcoming" && input.scope !== "All Market")
    return { status: "unresolved", reason: "MISSING_OR_INVALID_REQUEST_SCOPE" };
  if (typeof input.registeredAgentIsTuval !== "boolean" || typeof input.isOwnRenter !== "boolean")
    return { status: "unresolved", reason: "MISSING_REGISTERED_AGENT_IDENTITY" };
  if (input.representation === "renter" && typeof input.matchedAgentIsTuval !== "boolean")
    return { status: "unresolved", reason: "MISSING_CLOSING_AGENT_IDENTITY" };
  if (!input.renterName?.trim())
    return { status: "unresolved", reason: "MISSING_RENTER_NAME" };
  if ((input.representation === "owner" || input.registeredAgentIsTuval === false) && !input.registeredAgentName?.trim())
    return { status: "unresolved", reason: "MISSING_REGISTERED_AGENT_NAME" };
  if (input.representation === "renter" && !input.matchedAgentIsTuval && !input.matchedAgentName?.trim())
    return { status: "unresolved", reason: "MISSING_CLOSING_AGENT_NAME" };
  return { status: "unresolved", reason: "MISSING_REGISTERED_AGENT_IDENTITY" };
}
