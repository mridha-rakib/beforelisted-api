// Background-work selection (Phase 10 pre-staging correction).
//
// Every environment follows explicit configuration; NODE_ENV alone never
// starts background work, so a staging process cannot run production jobs by
// accident. Two groups are distinguished:
//
// - Outbox workers (ENABLE_OUTBOX_WORKERS): CRM registration dispatch and
//   secondary-copy recovery. They only deliver records this deployment already
//   queued in its own database.
// - Scheduled jobs (ENABLE_SCHEDULED_JOBS): business sweeps that select
//   requests and email renters (expiration, search confirmation and the
//   Upcoming expansion reminder).
//
// When ENABLE_OUTBOX_WORKERS is unset it follows ENABLE_SCHEDULED_JOBS, which
// keeps the earlier development behaviour. Production startup requires both
// flags to be set explicitly (see production-safeguards.ts). The lease renewal
// scheduler is intentionally not part of either group and stays unregistered.

export interface BackgroundWorkConfiguration {
  ENABLE_SCHEDULED_JOBS?: boolean;
  ENABLE_OUTBOX_WORKERS?: boolean;
}

export interface BackgroundWorkSelection {
  scheduledJobs: boolean;
  outboxWorkers: boolean;
}

export function resolveBackgroundWork(config: BackgroundWorkConfiguration): BackgroundWorkSelection {
  const scheduledJobs = config.ENABLE_SCHEDULED_JOBS === true;
  return {
    scheduledJobs,
    outboxWorkers: config.ENABLE_OUTBOX_WORKERS ?? scheduledJobs,
  };
}
