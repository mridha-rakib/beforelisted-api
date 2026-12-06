import { logger } from "@/middlewares/pino-logger";
import { LeaseRenewalEventModel } from "@/modules/renter/lease-renewal-event.model";
import { RenterModel } from "@/modules/renter/renter.model";
import { User } from "@/modules/user/user.model";

import { loadLeaseRenewalCandidate } from "./lease-renewal-candidate.js";
import { renewalCycleDueOnNewYorkDate } from "./lease-renewal-eligibility.js";
import { leaseRenewalTemplate } from "./lease-renewal.template.js";
import { sendMarketingEmail } from "./marketing-email.service.js";

/** One due day only: never scan or dispatch an earlier missed cycle. */
export async function processLeaseRenewalRenter(renterId: string, now: Date): Promise<void> {
  const renter = await RenterModel.findOne({ _id: renterId, isDeleted: false }).lean();
  if (!renter?.userId) 
    return;
  const user = await User.findById(renter.userId).select("createdAt").lean();
  const registrationDate = user?.createdAt;
  const cycle = renewalCycleDueOnNewYorkDate(registrationDate, now);
  if (cycle === null) {
    if (!(registrationDate instanceof Date) || !Number.isFinite(registrationDate.getTime()))
      logger.warn({ renterId, reason: "missing_registration_date" }, "Lease renewal excluded");
    return;
  }
  try {
    await LeaseRenewalEventModel.create({ renterId, cycle, dueAt: now, status: "processing", updatedAt: now });
  }
  catch (error) {
    if ((error as { code?: number }).code === 11000) 
      return;
    throw error;
  }
  let providerMessageId: string | undefined;
  const finish = async (status: "skipped" | "blocked" | "accepted" | "uncertain" | "failed" | "suppressed", reason: string) => {
    const result = await LeaseRenewalEventModel.updateOne(
      { renterId, cycle, status: "processing" },
      { $set: { status, reason, updatedAt: new Date(), ...(providerMessageId ? { messageId: providerMessageId } : {}) } },
      { writeConcern: { w: "majority" } },
    );
    if (result.modifiedCount !== 1) 
      throw new Error("Lease renewal outcome requires reconciliation");
  };
  try {
    const candidate = await loadLeaseRenewalCandidate(renterId, new Date());
    if (candidate.status !== "eligible" || candidate.cycle !== cycle) {
      await finish("skipped", candidate.status);
      return;
    }
    const agentId = renter.referredByAgentId;
    if (!agentId) {
      await finish("blocked", "missing_registered_agent");
      return; 
    }
    const agent = await User.findById(agentId).select("fullName role").lean();
    const firstName = renter.fullName?.trim().split(/\s+/)[0];
    if (!firstName || !agent?.fullName?.trim() || agent.role !== "Agent") {
      await finish("blocked", "missing_registered_agent_or_name");
      return;
    }
    const template = leaseRenewalTemplate(firstName, agent.fullName);
    const result = await sendMarketingEmail(renterId, template, async () => {
      const fresh = await loadLeaseRenewalCandidate(renterId, new Date());
      const current = await RenterModel.findOne({ _id: renterId, isDeleted: false }).lean();
      return fresh.status === "eligible" && fresh.cycle === cycle
        && String(current?.referredByAgentId ?? "") === String(agentId);
    });
    providerMessageId = result.outcome !== "suppressed" && result.messageId?.trim()
      && !["undefined", "null"].includes(result.messageId.trim()) && !result.messageId.startsWith("sandbox-")
      ? result.messageId.trim()
      : undefined;
    const outcome = result.outcome === "sent" && !providerMessageId ? "uncertain" : result.outcome;
    await finish(outcome === "sent" ? "accepted" : outcome, outcome);
  }
  catch (error) {
    // Once the provider may have been called, the outcome is uncertain. Never retry.
    const message = error instanceof Error ? error.message : "";
    const knownBlocked = message === "Marketing delivery is disabled pending unsubscribe integration" || message === "Marketing message stream is not safely configured" || message === "Marketing unsubscribe signing is not configured" || message === "Marketing unsubscribe page is not configured";
    try {
      await finish(knownBlocked ? "blocked" : "uncertain", knownBlocked ? "marketing_configuration" : "dispatch_or_preparation_failed");
    }
    catch {
      // May already be accepted if an acknowledgement was lost. Never overwrite
      // a terminal state, reclaim the claim, or send again to repair a DB failure.
      logger.error({ renterId, cycle, reason: "outcome_persistence_unconfirmed" }, "Lease renewal requires operator reconciliation");
    }
  }
}

export async function runLeaseRenewalSweep(now = new Date()): Promise<void> {
  // No historical dates are replayed. Each worker inspects only its current day.
  const cursor = RenterModel.find({ isDeleted: false }).select("_id").lean().cursor();
  for await (const renter of cursor) {
    try {
      await processLeaseRenewalRenter(String(renter._id), now);
    }
    catch { logger.error({ renterId: String(renter._id) }, "Lease renewal processing failed; operator review required"); }
  }
}
