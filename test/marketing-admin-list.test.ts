import { describe, expect, it, vi } from "vitest";

import { RenterModel } from "../src/modules/renter/renter.model.js";
import { RenterRepository } from "../src/modules/renter/renter.repository.js";
import { RenterService } from "../src/modules/renter/renter.service.js";

describe("marketing preferences in the existing admin renter list", () => {
  it("projects the preference fields in the listing aggregation", async () => {
    const aggregate = vi.spyOn(RenterModel, "aggregate")
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never);
    try {
      await new RenterRepository().findAllWithListingCount({});
      const pipeline = aggregate.mock.calls[0][0] as any[];
      expect(pipeline.find(stage => stage.$project?.marketing_emails).$project).toMatchObject({
        marketing_emails: 1,
        marketing_unsubscribed_date: 1,
        marketing_unsubscribed_source: 1,
      });
    }
    finally {
      aggregate.mockRestore();
    }
  });

  it("returns existing records as Active and retains renter-originated unsubscribe details", async () => {
    const date = new Date("2026-01-01T00:00:00Z");
    const service = Object.create(RenterService.prototype) as any;
    service.repository = { findAllWithListingCount: vi.fn().mockResolvedValue({
      data: [
        { email: "one@example.invalid", registrationType: "normal" },
        { email: "two@example.invalid", registrationType: "normal", marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter", marketing_unsubscribed_date: date },
      ],
      pagination: { currentPage: 1 },
    }) };
    service.blockedEmailService = { getActiveEmailSet: vi.fn().mockResolvedValue(new Set()) };
    const result = await service.getAllRenters({ page: 1 });
    expect(result.data[0]).toMatchObject({ marketing_emails: "Active", marketing_unsubscribed_date: null, marketing_unsubscribed_source: null });
    expect(result.data[1]).toMatchObject({ marketing_emails: "Unsubscribed", marketing_unsubscribed_date: date, marketing_unsubscribed_source: "Renter" });
    expect(result.pagination).toEqual({ currentPage: 1 });
  });
});
