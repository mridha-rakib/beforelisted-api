import cron from "node-cron";

import { logger } from "@/middlewares/pino-logger";
import { runLeaseRenewalSweep } from "@/services/lease-renewal-scheduler";

/** Deliberately not registered at application startup while marketing is blocked. */
export function startLeaseRenewalJob(): void {
  cron.schedule("0 9 * * *", () => {
    void runLeaseRenewalSweep().catch(() => logger.error("Lease renewal sweep failed"));
  }, { timezone: "America/New_York" });
}
