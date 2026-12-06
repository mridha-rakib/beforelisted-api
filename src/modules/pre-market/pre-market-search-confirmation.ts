// Search-confirmation lifecycle extracted from PreMarketService (Phase 10
// Section 11): Template 26 confirmation reminders, the confirm link, the
// automatic archive after a missed confirmation, and the single Template 32
// upcoming search expansion reminder. Behaviour is pinned by
// test/pre-market-search-lifecycle-characterization.test.ts.
//
// Repositories and helpers are supplied per call through
// SearchConfirmationDeps, so PreMarketService keeps ownership of agent
// lookups, recipient rules and link building.
import { randomBytes } from "node:crypto";

import { logger } from "@/middlewares/pino-logger";
import { emailService } from "@/services/email.service";
import { BadRequestException } from "@/utils/app-error.utils";

import type { GrantAccessRepository } from "../grant-access/grant-access.repository.js";
import type { RenterRepository } from "../renter/renter.repository.js";
import type { IPreMarketRequest } from "./pre-market.model.js";
import type { PreMarketRepository } from "./pre-market.repository.js";

export const SEARCH_CONFIRMATION_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000;
export const SEARCH_CONFIRMATION_EXPIRY_MS = 3 * 24 * 60 * 60 * 1000;
export const UPCOMING_SEARCH_EXPANSION_REMINDER_DELAY_MS
  = 7 * 24 * 60 * 60 * 1000;

export interface SearchActivitySnapshot {
  lastConfirmedAt: Date | null;
  upcomingScopeSelectedAt: Date | null;
  upcomingSearchExpansionReminderSentAt: Date | null;
  allMarketOfferToggleEmailCount: number;
  pendingConfirmationToken: string | null;
  pendingConfirmationExpiresAt: Date | null;
}

export interface SearchConfirmationDeps {
  preMarketRepository: Pick<
    PreMarketRepository,
    | "archiveExpiredSearchConfirmation"
    | "findActiveRequestsForSearchConfirmationSweep"
    | "findActiveUpcomingRequestsForSearchExpansionReminderSweep"
    | "findByConfirmedSearchConfirmationToken"
    | "findByPendingSearchConfirmationToken"
    | "getRequestById"
    | "markUpcomingSearchExpansionReminderSent"
    | "updateById"
  >;
  renterRepository: Pick<RenterRepository, "findRenterWithReferrer">;
  grantAccessRepository: Pick<GrantAccessRepository, "findLatestMatchedAtByRequestIds">;
  getSearchActivity: (request: IPreMarketRequest | Record<string, any>) => SearchActivitySnapshot;
  getSearchConfirmationAnchor: (request: IPreMarketRequest | Record<string, any>, latestMatchedAt?: Date | null) => Date;
  resetSearchConfirmationActivity: (
    searchActivity: Record<string, any> | null | undefined,
    updates: { lastConfirmedAt: Date; lastConfirmedToken: string; lastConfirmedTokenUsedAt: Date },
  ) => Record<string, any>;
  resolveRegisteredAgentId: (request: IPreMarketRequest) => Promise<string | null>;
  getMatchedAgentIds: (preMarketRequestId: string) => Promise<string[]>;
  getAgentInfo: (agentId?: string | null) => Promise<{ email: string }>;
  buildUniqueEmailList: (
    emails: Array<string | undefined | null>,
    excludedEmails?: Array<string | undefined | null>,
  ) => string[] | undefined;
  escapeEmailHtml: (value: string | undefined | null) => string;
  buildConfirmationLink: (token: string) => string;
  buildEditRequestLink: (requestId: string) => string;
}

/**
 * Confirms that a renter's search is still active from an emailed confirmation token.
 * Expects a valid pending confirmation token.
 * Can fail when the token is invalid, expired, already used, or tied to a deleted/inactive request.
 */
export async function confirmSearchToken(
  token: string,
  deps: SearchConfirmationDeps,
): Promise<{
  requestId: string;
  confirmedAt: Date;
  renterFullName: string;
}> {
  const request
    = await deps.preMarketRepository.findByPendingSearchConfirmationToken(
      token,
    );

  if (!request) {
    const confirmedRequest
      = await deps.preMarketRepository.findByConfirmedSearchConfirmationToken(
        token,
      );

    if (!confirmedRequest) {
      throw new BadRequestException("This confirmation link is invalid.");
    }

    const confirmedSearchActivity = deps.getSearchActivity(confirmedRequest);
    if (!confirmedSearchActivity.lastConfirmedAt) {
      throw new BadRequestException("This confirmation link is invalid.");
    }

    if (
      confirmedRequest.isDeleted
      || confirmedRequest.status === "deleted"
      || confirmedRequest.isActive === false
    ) {
      throw new BadRequestException("This request is no longer active.");
    }

    if (
      Array.isArray((confirmedRequest as any)?.agentArchives)
      && (confirmedRequest as any).agentArchives.length > 0
    ) {
      throw new BadRequestException(
        "This request has already been archived.",
      );
    }

    if (confirmedSearchActivity.pendingConfirmationToken) {
      throw new BadRequestException(
        "A newer confirmation email was sent. Please use the latest Confirm My Search link.",
      );
    }

    const renter = await deps.renterRepository.findRenterWithReferrer(
      confirmedRequest.renterId.toString(),
    );
    const renterUser
      = renter?.userId && typeof renter.userId === "object"
        ? renter.userId
        : null;

    return {
      requestId:
        confirmedRequest.requestId
        || confirmedRequest.requestName
        || confirmedRequest._id.toString(),
      confirmedAt: confirmedSearchActivity.lastConfirmedAt,
      renterFullName: renter?.fullName || renterUser?.fullName || "there",
    };
  }

  if (
    request.isDeleted
    || request.status === "deleted"
    || request.isActive === false
  ) {
    throw new BadRequestException("This request is no longer active.");
  }

  if (
    Array.isArray((request as any)?.agentArchives)
    && (request as any).agentArchives.length > 0
  ) {
    throw new BadRequestException("This request has already been archived.");
  }

  const searchActivity = deps.getSearchActivity(request);
  const now = new Date();

  if (
    !searchActivity.pendingConfirmationToken
    || searchActivity.pendingConfirmationToken !== token
  ) {
    throw new BadRequestException("This confirmation link is invalid.");
  }

  if (
    !searchActivity.pendingConfirmationExpiresAt
    || searchActivity.pendingConfirmationExpiresAt.getTime() < now.getTime()
  ) {
    throw new BadRequestException("This confirmation link has expired.");
  }

  const renter = await deps.renterRepository.findRenterWithReferrer(
    request.renterId.toString(),
  );
  const renterUser
    = renter?.userId && typeof renter.userId === "object"
      ? renter.userId
      : null;
  const renterFullName = renter?.fullName || renterUser?.fullName || "there";

  await deps.preMarketRepository.updateById(request._id.toString(), {
    searchActivity: deps.resetSearchConfirmationActivity(
      (request as any).searchActivity,
      {
        lastConfirmedAt: now,
        lastConfirmedToken: token,
        lastConfirmedTokenUsedAt: now,
      },
    ),
  } as Partial<IPreMarketRequest>);

  return {
    requestId:
      request.requestId || request.requestName || request._id.toString(),
    confirmedAt: now,
    renterFullName,
  };
}

/**
 * Runs the scheduled sweep that archives stale searches or sends confirmation reminders.
 * Expects no direct input and processes requests due for search-activity checks.
 * Can fail per request while continuing the sweep; individual reminder/archive errors are counted and logged.
 */
export async function runSearchConfirmationSweep(
  deps: SearchConfirmationDeps,
): Promise<{
  remindersSent: number;
  archivedRequests: number;
  failedCount: number;
}> {
  const now = new Date();
  const requests
    = await deps.preMarketRepository.findActiveRequestsForSearchConfirmationSweep();

  if (requests.length === 0) {
    return {
      remindersSent: 0,
      archivedRequests: 0,
      failedCount: 0,
    };
  }

  const requestIds = requests
    .map(request => request._id?.toString())
    .filter((id): id is string => Boolean(id));
  const latestMatchedAtByRequestId
    = await deps.grantAccessRepository.findLatestMatchedAtByRequestIds(
      requestIds,
    );

  let remindersSent = 0;
  let archivedRequests = 0;
  let failedCount = 0;

  for (const request of requests) {
    try {
      if (
        request.isDeleted
        || request.status === "deleted"
        || request.isActive === false
      ) {
        continue;
      }

      if (
        Array.isArray((request as any)?.agentArchives)
        && (request as any).agentArchives.length > 0
      ) {
        continue;
      }

      const searchActivity = deps.getSearchActivity(request);
      if (
        searchActivity.pendingConfirmationToken
        && searchActivity.pendingConfirmationExpiresAt
      ) {
        if (
          searchActivity.pendingConfirmationExpiresAt.getTime()
          <= now.getTime()
        ) {
          const archived = await archiveForMissingSearchConfirmation(
            request,
            now,
            deps,
          );
          if (archived) {
            archivedRequests += 1;
          }
        }
        continue;
      }

      const latestMatchedAt
        = latestMatchedAtByRequestId.get(request._id.toString()) ?? null;
      const anchor = deps.getSearchConfirmationAnchor(
        request,
        latestMatchedAt,
      );
      if (
        anchor.getTime() + SEARCH_CONFIRMATION_INTERVAL_MS
        > now.getTime()
      ) {
        continue;
      }

      const reminderSent = await sendActiveSearchConfirmationReminder(
        request,
        now,
        deps,
      );
      if (reminderSent) {
        remindersSent += 1;
      }
    }
    catch (error) {
      failedCount += 1;
      logger.error(
        { error, requestId: request._id?.toString() },
        "Failed to process automatic search confirmation sweep item",
      );
    }
  }

  return {
    remindersSent,
    archivedRequests,
    failedCount,
  };
}

/**
 * Runs the scheduled sweep for Upcoming-only requests that should receive
 * the 7-day search expansion reminder.
 */
export async function runUpcomingSearchExpansionReminderSweep(
  deps: SearchConfirmationDeps,
): Promise<{
  remindersSent: number;
  skippedCount: number;
  failedCount: number;
}> {
  const now = new Date();
  const requests
    = await deps.preMarketRepository.findActiveUpcomingRequestsForSearchExpansionReminderSweep();

  let remindersSent = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const request of requests) {
    try {
      if (
        request.isDeleted
        || request.status === "deleted"
        || request.isActive === false
        || request.scope !== "Upcoming"
      ) {
        skippedCount += 1;
        continue;
      }

      if (
        Array.isArray((request as any)?.agentArchives)
        && (request as any).agentArchives.length > 0
      ) {
        skippedCount += 1;
        continue;
      }

      const searchActivity = deps.getSearchActivity(request);
      if (
        !searchActivity.upcomingScopeSelectedAt
        || searchActivity.upcomingSearchExpansionReminderSentAt
      ) {
        skippedCount += 1;
        continue;
      }

      // Any pre-day-7 toggle email suppresses the single automatic email.
      if (searchActivity.allMarketOfferToggleEmailCount > 0) {
        skippedCount += 1;
        continue;
      }

      if (
        searchActivity.upcomingScopeSelectedAt.getTime()
        + UPCOMING_SEARCH_EXPANSION_REMINDER_DELAY_MS
        > now.getTime()
      ) {
        skippedCount += 1;
        continue;
      }

      const reminderSent
        = await sendUpcomingSearchExpansionEmail(request, now, deps);
      if (reminderSent) {
        remindersSent += 1;
      }
    }
    catch (error) {
      failedCount += 1;
      logger.error(
        { error, requestId: request._id?.toString() },
        "Failed to process upcoming search expansion reminder sweep item",
      );
    }
  }

  return {
    remindersSent,
    skippedCount,
    failedCount,
  };
}

async function sendActiveSearchConfirmationReminder(
  request: IPreMarketRequest,
  now: Date,
  deps: SearchConfirmationDeps,
): Promise<boolean> {
  const renter = await deps.renterRepository.findRenterWithReferrer(
    request.renterId.toString(),
  );
  if (!renter?.email) {
    logger.warn(
      { requestId: request._id?.toString() },
      "Skipping active search confirmation reminder because renter email is missing",
    );
    return false;
  }

  const registeredAgentId
    = await deps.resolveRegisteredAgentId(request);
  const matchedAgentIds = await deps.getMatchedAgentIds(
    request._id.toString(),
  );
  const [registeredAgent, matchedAgents] = await Promise.all([
    deps.getAgentInfo(registeredAgentId),
    Promise.all(matchedAgentIds.map(id => deps.getAgentInfo(id))),
  ]);

  const confirmationToken = randomBytes(24).toString("hex");
  const confirmationLink
    = deps.buildConfirmationLink(confirmationToken);
  const expiresAt = new Date(now.getTime() + SEARCH_CONFIRMATION_EXPIRY_MS);
  const firstName
    = renter.fullName?.trim().split(/\s+/)[0] || renter.fullName || "there";
  const cc = deps.buildUniqueEmailList(
    matchedAgents.map(agent => agent.email),
    [renter.email],
  );
  const bodyHtml = `
    <p>Hi ${deps.escapeEmailHtml(firstName)},</p>
    <p>We are currently working on your behalf to identify apartments that match your request, including opportunities that may not yet be publicly advertised.</p>
    <p>To continue your search, please confirm that you are still actively looking by clicking below:</p>
    <p><a href="${deps.escapeEmailHtml(confirmationLink)}"><strong style="color: #000000;">Confirm My Search</strong></a></p>
    <p>Once confirmed, your request will remain active and your next confirmation cycle will reset.</p>
    <p><strong style="color: #000000;">Important:</strong> If no action is taken, your request on BeforeListed&trade; will be automatically archived within 3 days.</p>
    <p>If you have any questions, you may reply directly to this email.</p>
    <p>Thank you,<br>BeforeListed&trade; Support</p>`;

  const result = await emailService.sendActiveSearchConfirmationReminder({
    to: renter.email,
    renterName: renter.fullName,
    subject:
      "Action Required: Confirm Your Search to Keep Your Request Active (3 days) \u2013 BeforeListed",
    headerTitle: "Confirm Your Search to Keep Your Request Active",
    bodyHtml,
    cc,
    replyTo: registeredAgent.email || "support@beforelisted.com",
    templateType: "ACTIVE_SEARCH_CONFIRMATION_REMINDER",
  });

  if (!result.success) {
    throw new Error(
      typeof result.error === "string"
        ? result.error
        : "Failed to send confirmation reminder",
    );
  }

  await deps.preMarketRepository.updateById(request._id.toString(), {
    searchActivity: {
      ...((request as any)?.searchActivity ?? {}),
      lastConfirmationEmailSentAt: now,
      pendingConfirmationToken: confirmationToken,
      pendingConfirmationSentAt: now,
      pendingConfirmationExpiresAt: expiresAt,
    },
  } as Partial<IPreMarketRequest>);

  return true;
}

export async function sendUpcomingSearchExpansionEmail(
  request: IPreMarketRequest,
  now: Date,
  deps: SearchConfirmationDeps,
  options: { markReminderSent?: boolean } = {},
): Promise<boolean> {
  const requestId = request._id?.toString();
  if (!requestId) {
    return false;
  }

  const renter = await deps.renterRepository.findRenterWithReferrer(
    request.renterId.toString(),
  );
  if (!renter?.email) {
    logger.warn(
      { requestId },
      "Skipping upcoming search expansion reminder because renter email is missing",
    );
    return false;
  }

  const registeredAgentId
    = await deps.resolveRegisteredAgentId(request);
  const registeredAgent = await deps.getAgentInfo(registeredAgentId);
  const firstName
    = renter.fullName?.trim().split(/\s+/)[0] || renter.fullName || "there";
  const editRequestLink = deps.buildEditRequestLink(requestId);
  const bodyHtml = `
    <p>Hi ${deps.escapeEmailHtml(firstName)},</p>
    <p>Finding the right upcoming rental can take time because we&rsquo;re looking for an apartment before it is publicly advertised that also closely matches your request.</p>
    <p>If you&rsquo;re concerned about missing apartments already on the market because they move quickly, you keep coming in second, you have trouble getting to showings, or you&rsquo;d simply appreciate a guiding hand, you can expand your request to include our Rental Specialist Service.</p>
    <p>Your upcoming request stays active while a rental specialist also assists with the publicly advertised market. In some cases, this may be the same agent already handling your upcoming request.</p>
    <p>Our rental specialists are experienced Corcoran agents with a proven rental track record, selected and matched to your request.</p>
    <p><strong>Your Rental Specialist Service includes:</strong></p>
    <ul>
      <li>Search multiple rental databases each morning for new opportunities.</li>
      <li>Vet and filter out poor quality, misleading, or unsuitable listings.</li>
      <li>Contact agents and owners to confirm availability before scheduling showings.</li>
      <li>Create and coordinate apartment tours.</li>
      <li>Take apartment videos for you when you cannot attend in person.</li>
      <li>Share available information about known issues with certain buildings or owners, based on decades of NYC rental experience.</li>
      <li>Review and organize your application documents and suggest ways to strengthen your application when needed.</li>
      <li>Advise you on rental offers, help protect your interests, and guide you through the application and lease signing process.</li>
    </ul>
    <p>There is no upfront broker fee. A fee is due only if an apartment is secured, and you pay it only once, whether through an upcoming opportunity or a publicly advertised listing. The fee is typically one month&rsquo;s rent and must be agreed to before the rental specialist begins working with you.</p>
    <p>Simply edit your request and change your agent assistance option to:</p>
    <p><strong>Rentals Publicly Advertised + BeforeListed&reg;</strong></p>
    <p>A rental specialist will then be matched with you and reach out directly.</p>
    <p style="margin: 28px 0; text-align: center;"><a href="${deps.escapeEmailHtml(editRequestLink)}" style="display: inline-block; padding: 12px 22px; background: #1890FF; border-radius: 6px; color: #FFFFFF; font-weight: 700; text-decoration: none;">Edit and Expand My Request</a></p>
    <p>If you prefer your request to remain limited to upcoming rentals only, no action is needed.</p>
    <p>Thank you,<br>BeforeListed&trade; Support</p>`;

  if (options.markReminderSent !== false) {
    const claimedRequest
      = await deps.preMarketRepository.markUpcomingSearchExpansionReminderSent(
        requestId,
        now,
      );
    if (!claimedRequest) {
      return false;
    }
  }

  const result
    = await emailService.sendUpcomingRequestSearchExpansionReminder({
      to: renter.email,
      renterName: renter.fullName,
      subject:
        "Still Searching? Add Rental Specialist Service to Your Request | BeforeListed\u00AE",
      headerTitle:
        "Still Searching? Add Rental Specialist Service to Your Request",
      bodyHtml,
      replyTo: registeredAgent.email || "support@beforelisted.com",
      templateType: "UPCOMING_REQUEST_SEARCH_EXPANSION_REMINDER",
    });

  if (!result.success) {
    throw new Error(
      typeof result.error === "string"
        ? result.error
        : "Failed to send upcoming search expansion reminder",
    );
  }

  return true;
}

async function archiveForMissingSearchConfirmation(
  request: IPreMarketRequest,
  now: Date,
  deps: SearchConfirmationDeps,
): Promise<boolean> {
  const requestId = request._id.toString();
  const latestRequest
    = await deps.preMarketRepository.getRequestById(requestId);

  if (
    !latestRequest
    || latestRequest.isDeleted
    || latestRequest.status === "deleted"
    || latestRequest.isActive === false
  ) {
    return false;
  }

  const latestSearchActivity = deps.getSearchActivity(latestRequest);
  if (
    !latestSearchActivity.pendingConfirmationToken
    || !latestSearchActivity.pendingConfirmationExpiresAt
    || latestSearchActivity.pendingConfirmationExpiresAt.getTime()
    > now.getTime()
    || (Array.isArray((latestRequest as any)?.agentArchives)
      && (latestRequest as any).agentArchives.length > 0)
  ) {
    return false;
  }

  const registeredAgentId
    = await deps.resolveRegisteredAgentId(latestRequest);
  const matchedAgentIds = await deps.getMatchedAgentIds(requestId);
  const affectedAgentIds = Array.from(
    new Set(
      [registeredAgentId, ...matchedAgentIds].filter((id): id is string =>
        Boolean(id),
      ),
    ),
  );

  if (affectedAgentIds.length === 0) {
    return false;
  }

  const archiveActorId = registeredAgentId || affectedAgentIds[0];
  const archivedRequest
    = await deps.preMarketRepository.archiveExpiredSearchConfirmation(
      requestId,
      latestSearchActivity.pendingConfirmationToken,
      now,
      affectedAgentIds.map(affectedAgentId => ({
        agentId: affectedAgentId,
        archivedByAgentId: archiveActorId,
        reason: "search_inactive_automatic",
        source: "system" as const,
        archivedAt: now,
      })),
    );

  if (!archivedRequest) {
    return false;
  }

  const currentRequest
    = await deps.preMarketRepository.getRequestById(requestId);
  const isStillSystemArchived = affectedAgentIds.every(
    affectedAgentId =>
      Array.isArray((currentRequest as any)?.agentArchives)
      && (currentRequest as any).agentArchives.some(
        (archive: any) =>
          archive?.agentId?.toString() === affectedAgentId
          && archive?.reason === "search_inactive_automatic"
          && archive?.source === "system",
      ),
  );

  if (!currentRequest || !isStillSystemArchived) {
    return false;
  }

  const renter = await deps.renterRepository.findRenterWithReferrer(
    currentRequest.renterId.toString(),
  );
  if (renter?.email) {
    const [registeredAgent, matchedAgents] = await Promise.all([
      deps.getAgentInfo(registeredAgentId),
      Promise.all(matchedAgentIds.map(id => deps.getAgentInfo(id))),
    ]);
    const firstName
      = renter.fullName?.trim().split(/\s+/)[0] || renter.fullName || "there";
    const cc = deps.buildUniqueEmailList(
      [registeredAgent.email, ...matchedAgents.map(agent => agent.email)],
      [renter.email],
    );
    const bodyHtml = `
      <p>Hi ${deps.escapeEmailHtml(firstName)},</p>
      <p>We didn&rsquo;t receive your search confirmation after our last email, so your request on BeforeListed&trade; has been <strong>paused and moved to our archive</strong>.</p>
      <p>If you&rsquo;re still searching, you can log in to your BeforeListed&trade; dashboard and unarchive your request directly, or simply reply to this email and we&rsquo;ll reactivate it right away.</p>
      <p>Active requests allow agents to continue reaching out to owners on your behalf for upcoming apartments that may not yet be advertised.</p>
      <p>If your plans have changed, no action is needed.</p>
      <p>If you&rsquo;d like to continue your search, we&rsquo;re here to help.</p>
      <p>Thank you,<br>BeforeListed&trade; Support</p>`;

    await emailService.sendRenterArchiveNotification({
      to: renter.email,
      renterName: renter.fullName,
      subject:
        "Still Searching? Your Request Was Archived & Search Paused | BeforeListed\u2122",
      headerTitle: "Your Request Was Paused",
      bodyHtml,
      cc,
      replyTo: registeredAgent.email || "support@beforelisted.com",
      templateType: "SYSTEM_ARCHIVED_SEARCH_CONFIRMATION_MISSING",
    });
  }

  return true;
}
