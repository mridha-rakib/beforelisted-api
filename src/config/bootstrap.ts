// file: src/config/bootstrap.ts

import { resolveBackgroundWork } from "@/config/background-work";
import { env } from "@/env";
import { startCrmOutboxRecoveryJob } from "@/jobs/crm-outbox-recovery.job";
import { startPreMarketExpirationJob } from "@/jobs/pre-market-expiration.job";
import { startPreMarketSearchConfirmationJob } from "@/jobs/pre-market-search-confirmation.job";
import { startPreMarketUpcomingSearchExpansionReminderJob } from "@/jobs/pre-market-upcoming-search-expansion-reminder.job";
import { logger } from "@/middlewares/pino-logger";
import { AgentProfileRepository } from "@/modules/agent/agent.repository";
import { AdminSeeder } from "@/seeders/admin.seeder";
import { AgentSeeder } from "@/seeders/agent.seeder";
import { NoticeSeeder } from "@/seeders/notice.seeder";
import { parseSecondaryCopyConfiguration } from "@/services/secondary-copy-outbox.service";

export async function bootstrapApplication(): Promise<void> {
  try {
    logger.info("Bootstrapping application...");
    if (env.NODE_ENV === "production") {
      // Section 5 secondary copies and the recovery worker fail closed without a
      // valid keyring; refuse to boot instead of silently dropping every copy.
      parseSecondaryCopyConfiguration();
    }

    await AdminSeeder.run();
    await AgentSeeder.run();
    const migratedAgentEmailSubscriptionCount
      = await new AgentProfileRepository().migrateLegacySharedRequestEmailSubscriptionField();
    if (migratedAgentEmailSubscriptionCount > 0) {
      logger.info(
        { migratedAgentEmailSubscriptionCount },
        "Migrated legacy shared request email subscriptions into emailSubscriptionEnabled",
      );
    }
    await NoticeSeeder.run();

    // Explicit configuration only: NODE_ENV never starts background work.
    const backgroundWork = resolveBackgroundWork(env);

    if (backgroundWork.outboxWorkers) {
      startCrmOutboxRecoveryJob();
    }
    if (backgroundWork.scheduledJobs) {
      startPreMarketExpirationJob();
      startPreMarketSearchConfirmationJob();
      startPreMarketUpcomingSearchExpansionReminderJob();
    }
    if (!backgroundWork.outboxWorkers || !backgroundWork.scheduledJobs) {
      logger.warn(
        { nodeEnv: env.NODE_ENV, ...backgroundWork },
        "Some background work is disabled for this process",
      );
    }

    logger.info("Application bootstrapped successfully");
  }
  catch (error) {
    logger.error(error, "Bootstrap failed");
    throw error;
  }
}
