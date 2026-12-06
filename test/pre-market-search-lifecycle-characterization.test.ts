// Characterization of the search-confirmation and archive-notification
// lifecycle (Section 11 decomposition guard). These cases pin recipients,
// notification ordering, error handling and archive transitions so that the
// lifecycle can be moved out of PreMarketService without behaviour change.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreMarketService } from "../src/modules/pre-market/pre-market.service.js";
import { emailService } from "../src/services/email.service.js";

vi.mock("../src/services/email.service", () => ({
  emailService: {
    sendActiveSearchConfirmationReminder: vi.fn(),
    sendRenterArchiveNotification: vi.fn(),
    sendRenterUnarchiveNotification: vi.fn(),
    sendUpcomingRequestSearchExpansionReminder: vi.fn(),
  },
}));

const REQUEST_ID = "665f1f77bcf86cd799439011";
const SECOND_REQUEST_ID = "665f1f77bcf86cd799439012";
const RENTER_ID = "665f1f77bcf86cd799439022";
const REGISTERED = "665f1f77bcf86cd799439033";
const MATCHED_ONE = "665f1f77bcf86cd799439044";
const MATCHED_TWO = "665f1f77bcf86cd799439055";
const MATCHED_THREE = "665f1f77bcf86cd799439066";
const NOW = new Date("2026-06-18T21:22:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

const AGENTS: Record<string, { email: string; fullName: string; title: string; brokerage: string; activationLink: string | null; disclosureLink: string | null }> = {
  [REGISTERED]: { email: "Registered@Example.com", fullName: "Rita Registered", title: "Licensed Associate", brokerage: "Corcoran", activationLink: "https://powerforms.example.invalid/reg", disclosureLink: "https://disclosure.example.invalid/reg" },
  [MATCHED_ONE]: { email: "matched.one@example.com", fullName: "Mo Matched", title: "Salesperson", brokerage: "Corcoran", activationLink: null, disclosureLink: "https://disclosure.example.invalid/m1" },
  // Same address as the registered agent with different case: must be deduplicated.
  [MATCHED_TWO]: { email: "registered@example.com", fullName: "Dup Agent", title: "Salesperson", brokerage: "Corcoran", activationLink: null, disclosureLink: null },
  // Same address as the renter: must be excluded from CC.
  [MATCHED_THREE]: { email: "RENTER@example.com", fullName: "Renter Twin", title: "Salesperson", brokerage: "Corcoran", activationLink: null, disclosureLink: null },
};
const DEFAULT_AGENT = { email: "default.agent@example.com", fullName: "Default Agent", title: "Licensed Real Estate Salesperson", brokerage: "Corcoran", activationLink: null, disclosureLink: null };

function agentInfo(id?: string | null) {
  const agent = id ? AGENTS[id] : DEFAULT_AGENT;
  return { id: id || "default", phoneNumber: "N/A", ...agent };
}

function buildRequest(overrides: Record<string, any> = {}) {
  return {
    _id: REQUEST_ID,
    renterId: RENTER_ID,
    requestId: "R-123456",
    requestName: "R-123456",
    isDeleted: false,
    isActive: true,
    status: "Available",
    scope: "Upcoming",
    createdAt: new Date(NOW.getTime() - 20 * DAY),
    searchActivity: {
      lastRenterUpdatedAt: new Date(NOW.getTime() - 20 * DAY),
      lastMatchedAt: null,
      lastConfirmedAt: null,
      lastConfirmationEmailSentAt: null,
      upcomingScopeSelectedAt: null,
      upcomingSearchExpansionReminderSentAt: null,
      pendingConfirmationToken: null,
      pendingConfirmationSentAt: null,
      pendingConfirmationExpiresAt: null,
    },
    agentArchives: [],
    ...overrides,
  };
}

function pendingExpiredRequest(overrides: Record<string, any> = {}) {
  return buildRequest({
    searchActivity: {
      ...buildRequest().searchActivity,
      lastConfirmationEmailSentAt: new Date(NOW.getTime() - 4 * DAY),
      pendingConfirmationToken: "expired-token",
      pendingConfirmationSentAt: new Date(NOW.getTime() - 4 * DAY),
      pendingConfirmationExpiresAt: new Date(NOW.getTime() - 60_000),
    },
    ...overrides,
  });
}

function systemArchived(request: any, agentIds: string[]) {
  return {
    ...request,
    agentArchives: agentIds.map(agentId => ({ agentId, archivedByAgentId: agentIds[0], reason: "search_inactive_automatic", source: "system", archivedAt: NOW })),
  };
}

function buildService(options: { registeredAgentId?: string | null; matchedAgentIds?: string[]; renter?: Record<string, any> | null } = {}) {
  const calls: string[] = [];
  const service = new PreMarketService() as any;
  const renter = options.renter === undefined ? { email: "renter@example.com", fullName: "Jane Renter" } : options.renter;
  service.preMarketRepository = {
    findByPendingSearchConfirmationToken: vi.fn().mockResolvedValue(null),
    findByConfirmedSearchConfirmationToken: vi.fn().mockResolvedValue(null),
    findActiveRequestsForSearchConfirmationSweep: vi.fn().mockResolvedValue([]),
    findActiveUpcomingRequestsForSearchExpansionReminderSweep: vi.fn().mockResolvedValue([]),
    getRequestById: vi.fn(),
    archiveExpiredSearchConfirmation: vi.fn(async () => {
      calls.push("archive");
      return { archived: true };
    }),
    markUpcomingSearchExpansionReminderSent: vi.fn(async (id: string) => {
      calls.push("claim");
      return { _id: id };
    }),
    updateById: vi.fn(async (id: string) => {
      calls.push(`update:${id}`);
      return { _id: id };
    }),
  };
  service.grantAccessRepository = { findLatestMatchedAtByRequestIds: vi.fn().mockResolvedValue(new Map()) };
  service.renterRepository = {
    findRenterWithReferrer: vi.fn(async () => {
      calls.push("renter");
      return renter;
    }),
  };
  service.resolveRegisteredAgentIdForRequest = vi.fn().mockResolvedValue(options.registeredAgentId === undefined ? REGISTERED : options.registeredAgentId);
  service.getMatchedAgentIdsForArchive = vi.fn().mockResolvedValue(options.matchedAgentIds ?? []);
  service.getArchiveAgentInfo = vi.fn(async (id?: string | null) => agentInfo(id));
  vi.mocked(emailService.sendActiveSearchConfirmationReminder).mockImplementation(async (payload: any) => {
    calls.push(`send:reminder:${payload.to}`);
    return { success: true } as any;
  });
  vi.mocked(emailService.sendRenterArchiveNotification).mockImplementation(async () => {
    calls.push("send:archive");
    return { success: true } as any;
  });
  vi.mocked(emailService.sendRenterUnarchiveNotification).mockImplementation(async () => {
    calls.push("send:unarchive");
    return { success: true } as any;
  });
  vi.mocked(emailService.sendUpcomingRequestSearchExpansionReminder).mockImplementation(async () => {
    calls.push("send:upcoming");
    return { success: true } as any;
  });
  service.preMarketRepository.getRequestById.mockImplementation(async () => {
    calls.push("read");
    return null;
  });
  return { service, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("confirmActiveSearchRequest transitions", () => {
  it("consumes a valid pending token, clears pending state and keeps unrelated activity", async () => {
    const { service } = buildService({ renter: { email: "renter@example.com", fullName: "Jane Q Renter" } });
    const request = buildRequest({
      searchActivity: {
        ...buildRequest().searchActivity,
        upcomingScopeSelectedAt: new Date("2026-06-01T00:00:00.000Z"),
        pendingConfirmationToken: "tok",
        pendingConfirmationSentAt: new Date(NOW.getTime() - DAY),
        pendingConfirmationExpiresAt: new Date(NOW.getTime() + DAY),
      },
    });
    service.preMarketRepository.findByPendingSearchConfirmationToken.mockResolvedValue(request);

    await expect(service.confirmActiveSearchRequest("tok")).resolves.toEqual({ requestId: "R-123456", confirmedAt: NOW, renterFullName: "Jane Q Renter" });
    expect(service.preMarketRepository.updateById).toHaveBeenCalledTimes(1);
    expect(service.preMarketRepository.updateById).toHaveBeenCalledWith(REQUEST_ID, {
      searchActivity: {
        ...request.searchActivity,
        pendingConfirmationToken: null,
        pendingConfirmationSentAt: null,
        pendingConfirmationExpiresAt: null,
        lastConfirmedAt: NOW,
        lastConfirmedToken: "tok",
        lastConfirmedTokenUsedAt: NOW,
      },
    });
  });

  it.each([
    ["expired", { pendingConfirmationToken: "tok", pendingConfirmationExpiresAt: new Date(NOW.getTime() - 1) }, {}, "This confirmation link has expired."],
    ["mismatched", { pendingConfirmationToken: "other", pendingConfirmationExpiresAt: new Date(NOW.getTime() + DAY) }, {}, "This confirmation link is invalid."],
    ["archived", { pendingConfirmationToken: "tok", pendingConfirmationExpiresAt: new Date(NOW.getTime() + DAY) }, { agentArchives: [{ agentId: REGISTERED }] }, "This request has already been archived."],
    ["inactive", { pendingConfirmationToken: "tok", pendingConfirmationExpiresAt: new Date(NOW.getTime() + DAY) }, { isActive: false }, "This request is no longer active."],
    ["deleted", { pendingConfirmationToken: "tok", pendingConfirmationExpiresAt: new Date(NOW.getTime() + DAY) }, { status: "deleted" }, "This request is no longer active."],
  ])("rejects a %s pending token without writing", async (_label, activity, overrides, message) => {
    const { service } = buildService();
    service.preMarketRepository.findByPendingSearchConfirmationToken.mockResolvedValue(
      buildRequest({ searchActivity: { ...buildRequest().searchActivity, ...activity }, ...overrides }),
    );
    await expect(service.confirmActiveSearchRequest("tok")).rejects.toThrow(message);
    expect(service.preMarketRepository.updateById).not.toHaveBeenCalled();
  });

  it("treats a reused confirmed token as idempotent and falls back to the user name", async () => {
    const confirmedAt = new Date(NOW.getTime() - DAY);
    const { service } = buildService({ renter: { email: "renter@example.com", userId: { fullName: "User Level Name" } } });
    service.preMarketRepository.findByConfirmedSearchConfirmationToken.mockResolvedValue(
      buildRequest({ searchActivity: { ...buildRequest().searchActivity, lastConfirmedAt: confirmedAt, lastConfirmedToken: "tok" } }),
    );
    await expect(service.confirmActiveSearchRequest("tok")).resolves.toEqual({ requestId: "R-123456", confirmedAt, renterFullName: "User Level Name" });
    expect(service.preMarketRepository.updateById).not.toHaveBeenCalled();
  });

  it.each([
    ["unknown token", null, "This confirmation link is invalid."],
    ["confirmed record without a confirmation time", { lastConfirmedAt: null }, "This confirmation link is invalid."],
    ["superseded token", { lastConfirmedAt: new Date(NOW.getTime() - DAY), pendingConfirmationToken: "newer" }, "A newer confirmation email was sent. Please use the latest Confirm My Search link."],
  ])("rejects a reused link: %s", async (_label, activity, message) => {
    const { service } = buildService();
    service.preMarketRepository.findByConfirmedSearchConfirmationToken.mockResolvedValue(
      activity ? buildRequest({ searchActivity: { ...buildRequest().searchActivity, ...activity } }) : null,
    );
    await expect(service.confirmActiveSearchRequest("tok")).rejects.toThrow(message);
    expect(service.preMarketRepository.updateById).not.toHaveBeenCalled();
  });
});

describe("search confirmation reminder (Template 26)", () => {
  it("emails the renter first, CCs unique matched agents only, then persists the emailed token", async () => {
    const { service, calls } = buildService({ matchedAgentIds: [MATCHED_ONE, MATCHED_TWO, MATCHED_THREE], renter: { email: "renter@example.com", fullName: "<Jane> Renter" } });
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([buildRequest()]);

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 1, archivedRequests: 0, failedCount: 0 });

    expect(calls).toEqual(["renter", "send:reminder:renter@example.com", `update:${REQUEST_ID}`]);
    const payload = vi.mocked(emailService.sendActiveSearchConfirmationReminder).mock.calls[0][0] as any;
    expect(payload).toMatchObject({
      to: "renter@example.com",
      renterName: "<Jane> Renter",
      subject: "Action Required: Confirm Your Search to Keep Your Request Active (3 days) – BeforeListed",
      headerTitle: "Confirm Your Search to Keep Your Request Active",
      cc: ["matched.one@example.com", "registered@example.com"],
      replyTo: "Registered@Example.com",
      templateType: "ACTIVE_SEARCH_CONFIRMATION_REMINDER",
    });
    expect(payload.bodyHtml).toContain("Hi &lt;Jane&gt;,");

    const update = service.preMarketRepository.updateById.mock.calls[0][1].searchActivity;
    expect(update.pendingConfirmationToken).toMatch(/^[0-9a-f]{48}$/);
    expect(payload.bodyHtml).toContain(`/pre-market/confirm-active-search?token=${update.pendingConfirmationToken}`);
    expect(update).toEqual({
      ...buildRequest().searchActivity,
      lastConfirmationEmailSentAt: NOW,
      pendingConfirmationToken: update.pendingConfirmationToken,
      pendingConfirmationSentAt: NOW,
      pendingConfirmationExpiresAt: new Date(NOW.getTime() + 3 * DAY),
    });
  });

  it("falls back to the support reply-to address and omits CC without matched agents", async () => {
    const { service } = buildService({ matchedAgentIds: [] });
    service.getArchiveAgentInfo = vi.fn(async () => ({ ...agentInfo(REGISTERED), email: "" }));
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([buildRequest()]);

    await service.processAutomaticSearchConfirmationSweep();

    const payload = vi.mocked(emailService.sendActiveSearchConfirmationReminder).mock.calls[0][0] as any;
    expect(payload.cc).toBeUndefined();
    expect(payload.replyTo).toBe("support@beforelisted.com");
  });

  it("counts a provider rejection as a failure, does not persist its token and continues the sweep", async () => {
    const { service } = buildService();
    vi.mocked(emailService.sendActiveSearchConfirmationReminder)
      .mockResolvedValueOnce({ success: false, error: "provider down" } as any)
      .mockResolvedValueOnce({ success: true } as any);
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([
      buildRequest(),
      buildRequest({ _id: SECOND_REQUEST_ID, requestId: "R-654321" }),
    ]);

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 1, archivedRequests: 0, failedCount: 1 });
    expect(service.preMarketRepository.updateById).toHaveBeenCalledTimes(1);
    expect(service.preMarketRepository.updateById.mock.calls[0][0]).toBe(SECOND_REQUEST_ID);
  });

  it("skips a renter without an email address without counting a reminder or failure", async () => {
    const { service } = buildService({ renter: { fullName: "No Email" } });
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([buildRequest()]);

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 0, archivedRequests: 0, failedCount: 0 });
    expect(emailService.sendActiveSearchConfirmationReminder).not.toHaveBeenCalled();
    expect(service.preMarketRepository.updateById).not.toHaveBeenCalled();
  });

  it("skips deleted, inactive and archived items before any lookup", async () => {
    const { service } = buildService();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([
      buildRequest({ isDeleted: true }),
      buildRequest({ isActive: false }),
      buildRequest({ status: "deleted" }),
      buildRequest({ agentArchives: [{ agentId: REGISTERED }] }),
    ]);

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 0, archivedRequests: 0, failedCount: 0 });
    expect(service.renterRepository.findRenterWithReferrer).not.toHaveBeenCalled();
    expect(service.preMarketRepository.getRequestById).not.toHaveBeenCalled();
  });

  it("neither reminds nor archives while a pending confirmation has not expired", async () => {
    const { service } = buildService();
    const request = pendingExpiredRequest();
    request.searchActivity.pendingConfirmationExpiresAt = new Date(NOW.getTime() + 60_000);
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 0, archivedRequests: 0, failedCount: 0 });
    expect(service.preMarketRepository.getRequestById).not.toHaveBeenCalled();
    expect(emailService.sendActiveSearchConfirmationReminder).not.toHaveBeenCalled();
  });
});

describe("automatic archive after a missed confirmation", () => {
  it("archives every affected agent with the registered actor, re-reads, then emails registered and matched agents", async () => {
    const { service, calls } = buildService({ matchedAgentIds: [MATCHED_ONE, REGISTERED, MATCHED_THREE] });
    const request = pendingExpiredRequest();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);
    service.preMarketRepository.getRequestById
      .mockImplementationOnce(async () => {
        calls.push("read");
        return request;
      })
      .mockImplementationOnce(async () => {
        calls.push("read");
        return systemArchived(request, [REGISTERED, MATCHED_ONE, MATCHED_THREE]);
      });

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 0, archivedRequests: 1, failedCount: 0 });

    expect(calls).toEqual(["read", "archive", "read", "renter", "send:archive"]);
    expect(service.preMarketRepository.archiveExpiredSearchConfirmation).toHaveBeenCalledWith(
      REQUEST_ID,
      "expired-token",
      NOW,
      [REGISTERED, MATCHED_ONE, MATCHED_THREE].map(agentId => ({ agentId, archivedByAgentId: REGISTERED, reason: "search_inactive_automatic", source: "system", archivedAt: NOW })),
    );
    expect(emailService.sendRenterArchiveNotification).toHaveBeenCalledWith(expect.objectContaining({
      to: "renter@example.com",
      renterName: "Jane Renter",
      subject: "Still Searching? Your Request Was Archived & Search Paused | BeforeListed™",
      headerTitle: "Your Request Was Paused",
      cc: ["Registered@Example.com", "matched.one@example.com"],
      replyTo: "Registered@Example.com",
      templateType: "SYSTEM_ARCHIVED_SEARCH_CONFIRMATION_MISSING",
    }));
  });

  it("uses the first matched agent as actor and the default agent as reply-to when no registered agent exists", async () => {
    const { service } = buildService({ registeredAgentId: null, matchedAgentIds: [MATCHED_ONE] });
    const request = pendingExpiredRequest();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);
    service.preMarketRepository.getRequestById.mockResolvedValueOnce(request).mockResolvedValueOnce(systemArchived(request, [MATCHED_ONE]));

    await service.processAutomaticSearchConfirmationSweep();

    expect(service.preMarketRepository.archiveExpiredSearchConfirmation.mock.calls[0][3]).toEqual([
      { agentId: MATCHED_ONE, archivedByAgentId: MATCHED_ONE, reason: "search_inactive_automatic", source: "system", archivedAt: NOW },
    ]);
    expect(emailService.sendRenterArchiveNotification).toHaveBeenCalledWith(expect.objectContaining({
      cc: ["default.agent@example.com", "matched.one@example.com"],
      replyTo: "default.agent@example.com",
    }));
  });

  it("does not archive when no agent is affected", async () => {
    const { service } = buildService({ registeredAgentId: null, matchedAgentIds: [] });
    const request = pendingExpiredRequest();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);
    service.preMarketRepository.getRequestById.mockResolvedValue(request);

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 0, archivedRequests: 0, failedCount: 0 });
    expect(service.preMarketRepository.archiveExpiredSearchConfirmation).not.toHaveBeenCalled();
  });

  it("does not email when the re-read shows only a partial system archive", async () => {
    const { service } = buildService({ matchedAgentIds: [MATCHED_ONE] });
    const request = pendingExpiredRequest();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);
    service.preMarketRepository.getRequestById.mockResolvedValueOnce(request).mockResolvedValueOnce(systemArchived(request, [REGISTERED]));

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toMatchObject({ archivedRequests: 0, failedCount: 0 });
    expect(emailService.sendRenterArchiveNotification).not.toHaveBeenCalled();
  });

  it("counts the archive but sends nothing when the renter has no email", async () => {
    const { service } = buildService({ renter: { fullName: "No Email" } });
    const request = pendingExpiredRequest();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);
    service.preMarketRepository.getRequestById.mockResolvedValueOnce(request).mockResolvedValueOnce(systemArchived(request, [REGISTERED]));

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toMatchObject({ archivedRequests: 1, failedCount: 0 });
    expect(emailService.sendRenterArchiveNotification).not.toHaveBeenCalled();
  });

  it("does not inspect the provider result of the archive email", async () => {
    const { service } = buildService();
    vi.mocked(emailService.sendRenterArchiveNotification).mockResolvedValue({ success: false, error: "rejected" } as any);
    const request = pendingExpiredRequest();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);
    service.preMarketRepository.getRequestById.mockResolvedValueOnce(request).mockResolvedValueOnce(systemArchived(request, [REGISTERED]));

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toMatchObject({ archivedRequests: 1, failedCount: 0 });
  });

  it("reports a thrown archive email as a sweep failure after the archive was written", async () => {
    const { service } = buildService();
    vi.mocked(emailService.sendRenterArchiveNotification).mockRejectedValue(new Error("transport crashed"));
    const request = pendingExpiredRequest();
    service.preMarketRepository.findActiveRequestsForSearchConfirmationSweep.mockResolvedValue([request]);
    service.preMarketRepository.getRequestById.mockResolvedValueOnce(request).mockResolvedValueOnce(systemArchived(request, [REGISTERED]));

    await expect(service.processAutomaticSearchConfirmationSweep()).resolves.toEqual({ remindersSent: 0, archivedRequests: 0, failedCount: 1 });
    expect(service.preMarketRepository.archiveExpiredSearchConfirmation).toHaveBeenCalledTimes(1);
  });
});

describe("upcoming search expansion reminder (Template 32)", () => {
  function upcomingRequest(activity: Record<string, any> = {}) {
    return buildRequest({ searchActivity: { ...buildRequest().searchActivity, upcomingScopeSelectedAt: new Date(NOW.getTime() - 8 * DAY), ...activity } });
  }

  it("claims the single reminder before emailing the renter without CC", async () => {
    const { service, calls } = buildService({ matchedAgentIds: [MATCHED_ONE] });
    service.preMarketRepository.findActiveUpcomingRequestsForSearchExpansionReminderSweep.mockResolvedValue([upcomingRequest()]);

    await expect(service.processUpcomingSearchExpansionReminderSweep()).resolves.toEqual({ remindersSent: 1, skippedCount: 0, failedCount: 0 });
    expect(calls).toEqual(["renter", "claim", "send:upcoming"]);
    const payload = vi.mocked(emailService.sendUpcomingRequestSearchExpansionReminder).mock.calls[0][0] as any;
    expect(payload.cc).toBeUndefined();
    expect(payload).toMatchObject({ to: "renter@example.com", replyTo: "Registered@Example.com", templateType: "UPCOMING_REQUEST_SEARCH_EXPANSION_REMINDER" });
  });

  it("sends nothing when another worker already claimed the reminder", async () => {
    const { service } = buildService();
    service.preMarketRepository.markUpcomingSearchExpansionReminderSent.mockResolvedValue(null);
    service.preMarketRepository.findActiveUpcomingRequestsForSearchExpansionReminderSweep.mockResolvedValue([upcomingRequest()]);

    await expect(service.processUpcomingSearchExpansionReminderSweep()).resolves.toEqual({ remindersSent: 0, skippedCount: 0, failedCount: 0 });
    expect(emailService.sendUpcomingRequestSearchExpansionReminder).not.toHaveBeenCalled();
  });

  it("keeps the claim and counts a failure when the provider rejects the reminder", async () => {
    const { service } = buildService();
    vi.mocked(emailService.sendUpcomingRequestSearchExpansionReminder).mockResolvedValue({ success: false, error: "provider down" } as any);
    service.preMarketRepository.findActiveUpcomingRequestsForSearchExpansionReminderSweep.mockResolvedValue([upcomingRequest()]);

    await expect(service.processUpcomingSearchExpansionReminderSweep()).resolves.toEqual({ remindersSent: 0, skippedCount: 0, failedCount: 1 });
    expect(service.preMarketRepository.markUpcomingSearchExpansionReminderSent).toHaveBeenCalledTimes(1);
    expect(service.preMarketRepository.updateById).not.toHaveBeenCalled();
  });

  it("is suppressed after any pre-day-7 All Market Offer toggle email", async () => {
    const { service } = buildService();
    service.preMarketRepository.findActiveUpcomingRequestsForSearchExpansionReminderSweep.mockResolvedValue([upcomingRequest({ allMarketOfferToggleEmailCount: 1 })]);

    await expect(service.processUpcomingSearchExpansionReminderSweep()).resolves.toEqual({ remindersSent: 0, skippedCount: 1, failedCount: 0 });
    expect(service.renterRepository.findRenterWithReferrer).not.toHaveBeenCalled();
  });

  it("sends the toggle-path email without claiming the day-7 reminder", async () => {
    const { service, calls } = buildService();
    await expect(service.sendUpcomingSearchExpansionReminder(upcomingRequest(), NOW, { markReminderSent: false })).resolves.toBe(true);
    expect(calls).toEqual(["renter", "send:upcoming"]);
  });
});

describe("agent archive and unarchive notifications", () => {
  const request = buildRequest();
  const matchedAgentIds = [MATCHED_ONE, MATCHED_TWO, MATCHED_THREE];

  it.each([
    ["registered_agent", "registration_missing", undefined, "Registered@Example.com", "ARCHIVE_REGISTERED_REGISTRATION_MISSING", "Action Required: Complete Your Registration to Activate Your Request – BeforeListed"],
    ["matched_agent", "disclosure_missing", ["Registered@Example.com"], "matched.one@example.com", "ARCHIVE_MATCHED_DISCLOSURE_MISSING", "Action Required: Please Confirm Disclosure to Proceed – BeforeListed"],
    ["registered_agent", "search_inactive", ["matched.one@example.com", "registered@example.com"], "Registered@Example.com", "ARCHIVE_REGISTERED_SEARCH_INACTIVE", "Your request is no longer active – BeforeListed"],
    ["matched_agent", "search_inactive", ["Registered@Example.com", "matched.one@example.com"], "Registered@Example.com", "ARCHIVE_MATCHED_SEARCH_INACTIVE", "Your request is no longer active – BeforeListed"],
    ["registered_agent", "client_placed", ["matched.one@example.com", "registered@example.com"], "Registered@Example.com", "ARCHIVE_REGISTERED_CLIENT_PLACED", "Congratulations on your new home! \u{1F389} — BeforeListed™"],
    ["matched_agent", "client_placed", ["Registered@Example.com", "matched.one@example.com"], "Registered@Example.com", "ARCHIVE_MATCHED_CLIENT_PLACED", "Congratulations on your new home! \u{1F389} — BeforeListed"],
  ])("%s / %s archive email recipients", async (source, reason, cc, replyTo, templateType, subject) => {
    const { service } = buildService();
    const actorAgentId = source === "registered_agent" ? REGISTERED : MATCHED_ONE;
    await service.sendArchiveNotification({ request, actorAgentId, registeredAgentId: REGISTERED, matchedAgentIds, reason, source });

    expect(emailService.sendRenterArchiveNotification).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(emailService.sendRenterArchiveNotification).mock.calls[0][0] as any;
    expect(payload).toMatchObject({ to: "renter@example.com", subject, replyTo, templateType });
    expect(payload.cc).toEqual(cc);
  });

  it("skips the archive email when the renter has no email", async () => {
    const { service } = buildService({ renter: { fullName: "No Email" } });
    await service.sendArchiveNotification({ request, actorAgentId: REGISTERED, registeredAgentId: REGISTERED, matchedAgentIds, reason: "search_inactive", source: "registered_agent" });
    expect(emailService.sendRenterArchiveNotification).not.toHaveBeenCalled();
  });

  it("sends the reactivation email to the renter with registered and matched agents on CC", async () => {
    const { service } = buildService({ matchedAgentIds });
    await service.sendUnarchiveNotification({ request, archiveReason: "search_inactive_automatic", unarchivingAgent: agentInfo(MATCHED_ONE) });

    const payload = vi.mocked(emailService.sendRenterUnarchiveNotification).mock.calls[0][0] as any;
    expect(payload).toMatchObject({
      to: "renter@example.com",
      subject: "Your request is now active – BeforeListed™",
      cc: ["Registered@Example.com", "matched.one@example.com"],
      replyTo: "Registered@Example.com",
      templateType: "RENTER_UNARCHIVED_REQUEST_NOTIFICATION",
    });
    expect(payload.bodyHtml).toContain("Your agent Mo Matched Salesperson with Corcoran, has reactivated your request.");
    expect(payload.bodyHtml).toContain("Search Inactive (E)");
  });
});
