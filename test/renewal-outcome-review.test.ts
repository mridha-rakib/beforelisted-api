import { afterEach, describe, expect, it, vi } from "vitest";

import { LeaseRenewalEventModel } from "../src/modules/renter/lease-renewal-event.model.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";
import { User } from "../src/modules/user/user.model.js";
import { processLeaseRenewalRenter } from "../src/services/lease-renewal-scheduler.js";
import { sendMarketingEmail } from "../src/services/marketing-email.service.js";

vi.mock("../src/services/marketing-email.service.js", () => ({ sendMarketingEmail: vi.fn() }));
vi.mock("../src/services/lease-renewal-eligibility.js", () => ({ renewalCycleDueOnNewYorkDate: () => 1 }));
vi.mock("../src/services/lease-renewal-candidate.js", () => ({ loadLeaseRenewalCandidate: async () => ({ status: "eligible", cycle: 1 }) }));

afterEach(() => vi.restoreAllMocks());

describe("lease renewal durable outcome", () => {
  it.each([
    ["sent", "accepted"], 
    ["uncertain", "uncertain"],
    ["failed", "failed"], 
    ["suppressed", "suppressed"],
  ] as const)("records %s as %s without another send", async (outcome, status) => {
    vi.spyOn(RenterModel, "findOne").mockReturnValue({ lean: async () => ({ userId: "synthetic-user", referredByAgentId: "synthetic-agent", fullName: "Synthetic Renter" }) } as never);
    vi.spyOn(User, "findById").mockReturnValue({ select: () => ({ lean: async () => ({ createdAt: new Date("2020-01-01"), fullName: "Synthetic Agent", role: "Agent" }) }) } as never);
    vi.spyOn(LeaseRenewalEventModel, "create").mockResolvedValue({} as never);
    const update = vi.spyOn(LeaseRenewalEventModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    vi.mocked(sendMarketingEmail).mockReset().mockResolvedValue({ outcome, ...(outcome === "sent" ? { messageId: "synthetic-provider-id" } : {}) });
    await processLeaseRenewalRenter("synthetic-renter", new Date("2026-01-01"));
    expect(update).toHaveBeenCalledWith(
      { renterId: "synthetic-renter", cycle: 1, status: "processing" },
      { $set: { status, reason: outcome, updatedAt: expect.any(Date), ...(outcome === "sent" ? { messageId: "synthetic-provider-id" } : {}) } },
      { writeConcern: { w: "majority" } },
    );
    expect(sendMarketingEmail).toHaveBeenCalledOnce();
  });
});
