export type LeaseRenewalRequest = {
  status?: string;
  isActive?: boolean;
  isDeleted?: boolean;
  agentArchives?: unknown[];
};

/** Arithmetic only; elapsed months and the permitted send window need a calendar policy. */
export function renewalCycleForElapsedMonths(months: number): number | null {
  if (!Number.isSafeInteger(months) || months < 10 || (months - 10) % 12 !== 0)
    return null;
  return (months - 10) / 12 + 1;
}

const newYorkCalendar = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

function localDate(value: Date): { year: number; month: number; day: number } {
  const parts = newYorkCalendar.formatToParts(value);
  return {
    year: Number(parts.find(part => part.type === "year")?.value),
    month: Number(parts.find(part => part.type === "month")?.value),
    day: Number(parts.find(part => part.type === "day")?.value),
  };
}

/** The due window is the New York calendar day; short months use their last day. */
export function renewalCycleDueOnNewYorkDate(userCreatedAt: unknown, now: Date): number | null {
  if (!(userCreatedAt instanceof Date) || !Number.isFinite(userCreatedAt.getTime()) || !Number.isFinite(now.getTime()))
    return null;
  const registered = localDate(userCreatedAt);
  const today = localDate(now);
  const elapsed = (today.year - registered.year) * 12 + today.month - registered.month;
  const cycle = renewalCycleForElapsedMonths(elapsed);
  if (cycle === null)
    return null;
  const lastDay = new Date(Date.UTC(today.year, today.month, 0)).getUTCDate();
  return today.day === Math.min(registered.day, lastDay) ? cycle : null;
}

/** Non-temporal checks only: the caller must provide the joined user's date. */
export function leaseRenewalEligibility(input: {
  userCreatedAt: unknown;
  marketingEmails: unknown;
  requests: LeaseRenewalRequest[];
}): "eligible" | "ineligible" | "invalid-registration-date" {
  if (!(input.userCreatedAt instanceof Date) || !Number.isFinite(input.userCreatedAt.getTime()))
    return "invalid-registration-date";
  if (input.marketingEmails !== undefined && input.marketingEmails !== "Active")
    return "ineligible";
  // Section 2.5 excludes any Status=Available request. Agent-scoped archives
  // or activity/deletion flags do not establish a global Archived status.
  if (input.requests.some(request => request.status === "Available")) 
    return "ineligible";
  return "eligible";
}
