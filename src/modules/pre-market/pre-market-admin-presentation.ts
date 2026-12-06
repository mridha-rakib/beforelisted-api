import type { IGrantAccessRequest } from "../grant-access/grant-access.model.js";
import type { AdminAgentRequestSummary, AdminRenterInfo, AgentRequestDetail } from "./pre-market.type.js";

/**
 * Pure admin read-model presentation for pre-market requests.
 *
 * The service keeps every repository lookup (batched for the admin list,
 * per-request for the admin detail view), performance metric and the default
 * referral-agent cache. These helpers only shape already-loaded records, so the
 * list and detail endpoints cannot drift apart.
 */
type AdminReferralInfo = NonNullable<AdminRenterInfo["referralInfo"]>;

export interface DefaultReferralAgentPresentation {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  activationLink: string | null;
  referralCode: string | null;
}

export function unknownAdminRenterInfo(): AdminRenterInfo {
  return {
    renterId: "",
    fullName: "Unknown renter",
    email: "",
    registrationType: "normal",
  };
}

/** Renter identity fields; referral information is attached by the caller. */
export function buildAdminRenterBaseInfo(renter: any): AdminRenterInfo {
  const profileImageUrl
    = typeof renter.userId === "object" && renter.userId
      ? renter.userId.profileImageUrl || null
      : null;

  return {
    renterId: renter._id?.toString() || renter.renterId?.toString() || "",
    fullName: renter.fullName || "",
    email: renter.email || "",
    phoneNumber: renter.phoneNumber,
    profileImageUrl,
    registrationType: renter.registrationType || "normal",
  };
}

export function buildAgentReferralInfo(
  referrer: any,
  referrerId: string,
  referrerAgentProfile: { activationLink?: string | null } | null | undefined,
): AdminReferralInfo {
  return {
    referrerId,
    referrerName: referrer.fullName || referrer.name || "Unknown",
    activationLink: referrerAgentProfile?.activationLink || null,
    referrerEmail: referrer.email || null,
    referrerPhoneNumber: referrer.phoneNumber || null,
    referralCode: referrer.referralCode || null,
    referrerType: "AGENT",
  };
}

export function buildAdminReferralInfo(
  referrer: any,
  referrerId: string,
): AdminReferralInfo {
  return {
    referrerId,
    referrerName: referrer.fullName || referrer.name || "Unknown",
    referrerEmail: referrer.email || null,
    referrerPhoneNumber: referrer.phoneNumber || null,
    referralCode: referrer.referralCode || null,
    referrerType: "ADMIN",
  };
}

export function buildDefaultReferralInfo(
  defaultAgent: DefaultReferralAgentPresentation,
): AdminReferralInfo {
  return {
    referrerId: defaultAgent.id,
    referrerName: defaultAgent.fullName,
    activationLink: defaultAgent.activationLink,
    referrerEmail: defaultAgent.email,
    referrerPhoneNumber: defaultAgent.phoneNumber,
    referralCode: defaultAgent.referralCode,
    referrerType: "AGENT",
  };
}

/** free/paid count as approved; pending/approved count as pending. */
export function summarizeAgentRequests(
  records: IGrantAccessRequest[] | null | undefined,
): AdminAgentRequestSummary {
  if (!records || records.length === 0) {
    return { total: 0, approve: 0, pending: 0 };
  }

  let approve = 0;
  let pending = 0;

  for (const record of records) {
    if (record.status === "free" || record.status === "paid") {
      approve += 1;
    }
    else if (record.status === "pending" || record.status === "approved") {
      pending += 1;
    }
  }

  return {
    total: records.length,
    approve,
    pending,
  };
}

export function buildAgentRequestDetail(
  req: any,
  agent: any,
  agentProfile: { activationLink?: string | null } | null | undefined,
): AgentRequestDetail {
  const agentUserId = req.agentId?.toString() || "";
  const agentInfo = agent
    ? {
        agentId: agent._id?.toString() || "",
        fullName: agent.fullName || "",
        email: agent.email || "",
        phoneNumber: agent.phoneNumber || undefined,
        role: (agent.role as string) || "Agent",
        activationLink: agentProfile?.activationLink || null,
        profileImageUrl: (agent.profileImageUrl || undefined) as
        | string
        | undefined,
      }
    : {
        agentId: agentUserId,
        fullName: "Unknown Agent",
        email: "",
        phoneNumber: undefined,
        role: "Agent",
        activationLink: agentProfile?.activationLink || null,
        profileImageUrl: undefined,
      };
  const baseStatus
    = (req.status as "pending" | "approved" | "free" | "rejected" | "paid")
      || "pending";
  const isChargePending
    = baseStatus === "pending"
      && req.adminDecision?.isFree === false
      && (req.payment?.paymentStatus || (req.payment as any)?.status)
      === "pending";
  const isChargeApplied
    = baseStatus === "pending"
      && req.adminDecision?.isFree === false
      && (req.payment?.amount > 0 || (req.payment as any)?.status) === "pending";
  const normalizedStatus
    = baseStatus === "approved" ? "approved" : baseStatus;
  const displayStatus
    = isChargePending && isChargeApplied ? "approved" : normalizedStatus;
  const paymentInfo
    = baseStatus === "free"
      ? {
          amount: req.payment?.amount || 0,
          currency: req.payment?.currency || "USD",
          status: "free",
        }
      : req.payment
        ? {
            amount: req.payment.amount || 0,
            currency: req.payment.currency || "USD",
            status: req.payment.paymentStatus || "pending",
          }
        : undefined;

  return {
    _id: req._id?.toString() || "",
    agentId: req.agentId?.toString() || "",
    agent: agentInfo,
    status: displayStatus,
    requestedAt: req.createdAt || new Date(),
    payment: paymentInfo,
  };
}
