import { PreMarketRequestModel } from "@/modules/pre-market/pre-market.model";
import { RenterModel } from "@/modules/renter/renter.model";
import { User } from "@/modules/user/user.model";

import { leaseRenewalEligibility, renewalCycleDueOnNewYorkDate } from "./lease-renewal-eligibility.js";

/** Read-only candidate check. No claim, provider call, or scheduler is started. */
export async function loadLeaseRenewalCandidate(renterId: string, now: Date): Promise<{ status: string; cycle?: number }> {
  const renter = await RenterModel.findOne({ _id: renterId, isDeleted: false })
    .select({ userId: 1, marketing_emails: 1 })
    .lean();
  if (!renter?.userId)
    return { status: "missing-renter" };
  const user = await User.findById(renter.userId).select({ createdAt: 1 }).lean();
  if (!(user?.createdAt instanceof Date) || !Number.isFinite(user.createdAt.getTime()))
    return { status: "invalid-registration-date" };
  const cycle = renewalCycleDueOnNewYorkDate(user.createdAt, now);
  if (cycle === null)
    return { status: "not-due" };

  // Fetch all request states: the model's default find middleware hides deleted
  // records and may also hide legacy records without isDeleted.
  const requests = await PreMarketRequestModel.find({ renterId: renter.userId })
    .setOptions({ includeDeleted: true })
    .select({ status: 1, isActive: 1, isDeleted: 1, agentArchives: 1 })
    .lean();
  const eligibility = leaseRenewalEligibility({ userCreatedAt: user.createdAt, marketingEmails: renter.marketing_emails, requests });
  return eligibility === "eligible" ? { status: "eligible", cycle } : { status: eligibility };
}
