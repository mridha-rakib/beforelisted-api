import type { IGrantAccessRequest } from "../grant-access/grant-access.model.js";

type AgentGrantAccessStatus
  = | "Available"
    | "requested"
    | "approved"
    | "pending"
    | "paid"
    | "free"
    | "rejected";

export class AgentAccessPresentation {
  public resolveGrantAccessStatus(
    grantAccess: IGrantAccessRequest | null,
    hasGrantAccess: boolean,
  ): AgentGrantAccessStatus {
    if (hasGrantAccess) {
      return "free";
    }

    if (!grantAccess) {
      return "Available";
    }

    if (grantAccess.representation_type === "owner_representation") {
      return "Available";
    }

    if (grantAccess.status === "free") {
      return "free";
    }

    if (grantAccess.status === "rejected") {
      return "rejected";
    }

    if (grantAccess.status === "paid") {
      return "paid";
    }

    const chargeAmount
      = grantAccess.payment?.amount
        ?? grantAccess.adminDecision?.chargeAmount
        ?? 0;
    const isChargedDecision
      = chargeAmount > 0 && grantAccess.adminDecision?.isFree !== true;

    if (grantAccess.status === "approved") {
      return isChargedDecision ? "approved" : "requested";
    }

    if (isChargedDecision) {
      return "approved";
    }

    if (grantAccess.status === "pending") {
      return "requested";
    }

    return grantAccess.status as AgentGrantAccessStatus;
  }

  public resolveAccessType(
    grantAccess: IGrantAccessRequest | null,
    hasGrantAccess: boolean,
  ): "admin-granted" | "payment-based" | "none" {
    if (hasGrantAccess) {
      return "admin-granted";
    }

    if (grantAccess?.representation_type === "owner_representation") {
      return "none";
    }

    if (grantAccess?.status === "free" || grantAccess?.status === "paid") {
      return "payment-based";
    }

    return "none";
  }

  public buildAgentAccessSummary(
    grantAccess: IGrantAccessRequest | null,
    hasGrantAccess: boolean,
  ) {
    const grantAccessStatus = this.resolveGrantAccessStatus(
      grantAccess,
      hasGrantAccess,
    );
    const accessType = this.resolveAccessType(grantAccess, hasGrantAccess);
    const chargeAmountValue
      = grantAccess?.payment?.amount
        ?? grantAccess?.adminDecision?.chargeAmount
        ?? 0;
    const hasCharge
      = chargeAmountValue > 0 && grantAccess?.adminDecision?.isFree !== true;
    const showPayment = ["approved", "free", "rejected", "paid"].includes(
      grantAccessStatus,
    );
    let paymentInfo: {
      amount: number;
      currency: string;
      status: string;
    } | null = null;

    if (showPayment && grantAccess) {
      if (grantAccessStatus === "free") {
        paymentInfo = {
          amount: grantAccess.payment?.amount ?? 0,
          currency: grantAccess.payment?.currency ?? "USD",
          status: "free",
        };
      }
      else if (grantAccessStatus === "rejected") {
        paymentInfo = {
          amount: grantAccess.payment?.amount ?? 0,
          currency: grantAccess.payment?.currency ?? "USD",
          status: "rejected",
        };
      }
      else if (grantAccessStatus === "approved") {
        paymentInfo = {
          amount: chargeAmountValue,
          currency: grantAccess.payment?.currency ?? "USD",
          status: grantAccess.payment?.paymentStatus ?? "pending",
        };
      }
      else if (grantAccessStatus === "paid") {
        paymentInfo = {
          amount: grantAccess.payment?.amount ?? chargeAmountValue,
          currency: grantAccess.payment?.currency ?? "USD",
          status: grantAccess.payment?.paymentStatus ?? "succeeded",
        };
      }
    }
    const chargeAmount = hasCharge ? chargeAmountValue : null;

    return {
      grantAccessStatus,
      accessType,
      canRequestAccess: grantAccessStatus === "Available",
      canSeeRenterInfo: accessType !== "none",
      grantAccessId: grantAccess?._id?.toString(),
      representation_type: grantAccess?.representation_type,
      representationSelectedAt: grantAccess?.representationSelectedAt,
      // Expose the caller's immutable match snapshot for audit/UI consumers;
      // never infer or overwrite it from the request's current scope.
      scopeAtMatch: grantAccess?.scopeAtMatch ?? null,
      matchedRenterUpdatedAt: grantAccess?.matchedRenterUpdatedAt ?? null,
      chargeAmount,
      payment: paymentInfo,
      showPayment,
    };
  }

  public resolveAgentResponseStatus(isMatched: boolean): "Open" | "Matched" {
    return isMatched ? "Matched" : "Open";
  }

  public hasAgentMatchedAccess(
    grantAccess: IGrantAccessRequest | null | undefined,
  ): boolean {
    return Boolean(
      grantAccess
      && grantAccess.representation_type !== "owner_representation"
      && ["approved", "free", "paid"].includes(String(grantAccess.status)),
    );
  }

  public hasAgentMatchedStatus(
    grantAccess: IGrantAccessRequest | null | undefined,
  ): boolean {
    return Boolean(
      grantAccess
      && grantAccess.representation_type !== "owner_representation"
      && ["pending", "approved", "free", "paid"].includes(
        String(grantAccess.status),
      ),
    );
  }

  public resolveAgentVisibleScope(
    scope: string | undefined,
    shouldDisplayMatchedScope: boolean,
  ): "Upcoming" | "All Market" | "Upcoming (M)" {
    if (scope === "All Market" && shouldDisplayMatchedScope) {
      return "Upcoming (M)";
    }

    return scope === "All Market" ? "All Market" : "Upcoming";
  }

  /**
   * All Market displays Upcoming (M) when any agent has matched, regardless
   * of representation or the scope at the time of the match.
   */
}
