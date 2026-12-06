import { describe, expect, it } from "vitest";

import { leaseRenewalEligibility, renewalCycleDueOnNewYorkDate, renewalCycleForElapsedMonths } from "../src/services/lease-renewal-eligibility.js";
import { LEASE_RENEWAL_SUBJECT, leaseRenewalTemplate } from "../src/services/lease-renewal.template.js";

describe("lease renewal due date and eligibility", () => {
  it.each([
    { status: "Available", isActive: false },
    { status: "Available", isDeleted: true },
    { status: "Available", agentArchives: [{}] },
  ])("does not infer a global Archived status from flags: %o", (request) => {
    expect(leaseRenewalEligibility({ userCreatedAt: new Date(), marketingEmails: "Active", requests: [request] })).toBe("ineligible");
  });
  it("schedules month 10 and every twelve months without an overdue catch-up", () => {
    expect([10, 22, 34, 46].map(renewalCycleForElapsedMonths)).toEqual([1, 2, 3, 4]);
    expect(renewalCycleForElapsedMonths(11)).toBeNull();
    expect(renewalCycleDueOnNewYorkDate(new Date("2024-01-15T12:00:00Z"), new Date("2024-11-16T12:00:00Z"))).toBeNull();
  });
  it("clamps month ends and leap years", () => {
    expect(renewalCycleDueOnNewYorkDate(new Date("2020-01-31T12:00:00Z"), new Date("2020-11-30T12:00:00Z"))).toBe(1);
    expect(renewalCycleDueOnNewYorkDate(new Date("2023-04-30T12:00:00Z"), new Date("2024-02-29T12:00:00Z"))).toBe(1);
    expect(renewalCycleDueOnNewYorkDate(new Date("2022-04-30T12:00:00Z"), new Date("2023-02-28T12:00:00Z"))).toBe(1);
  });
  it("excludes unsubscribed and available requests and does not invent dates", () => {
    const base = { userCreatedAt: new Date(), requests: [] };
    expect(leaseRenewalEligibility({ ...base, marketingEmails: undefined })).toBe("eligible");
    expect(leaseRenewalEligibility({ ...base, marketingEmails: "Unsubscribed" })).toBe("ineligible");
    expect(leaseRenewalEligibility({ ...base, marketingEmails: "Active", requests: [{ status: "Available" }] })).toBe("ineligible");
    expect(leaseRenewalEligibility({ ...base, marketingEmails: "Active", requests: [{ status: "Archived" }, { status: "Registered" }] })).toBe("eligible");
    expect(leaseRenewalEligibility({ ...base, userCreatedAt: null, marketingEmails: "Active" })).toBe("invalid-registration-date");
  });
  it("does not treat agent-scoped archives as an override of Available status", () => {
    expect(leaseRenewalEligibility({ userCreatedAt: new Date(), marketingEmails: "Active", requests: [{ status: "Available", agentArchives: [{}] }] })).toBe("ineligible");
  });
});

describe("Template 40a", () => {
  it("includes the subject, preheader, escaped names and fixed login return target", () => {
    const result = leaseRenewalTemplate("Riley & Co", "Alex <Agent>");
    expect(result.subject).toBe(LEASE_RENEWAL_SUBJECT);
    expect(result.html).toContain("See upcoming rentals with Alex &lt;Agent&gt; before they hit the market.");
    expect(result.html).toContain("Hi Riley &amp; Co,");
    expect(result.html).toContain("/signin?redirect=%2FRequest-Submlsslon-Page");
    expect(result.html).toContain("Put In My BeforeListed Request");
    expect(result.singleAttempt).toBe(true);
  });
  it("rejects absent registered agent and renter names", () => {
    expect(() => leaseRenewalTemplate("", "Agent")).toThrow();
    expect(() => leaseRenewalTemplate("Renter", "")).toThrow();
  });
});
