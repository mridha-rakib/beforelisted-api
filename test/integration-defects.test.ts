import { afterEach, describe, expect, it, vi } from "vitest";

import { PreMarketRepository } from "../src/modules/pre-market/pre-market.repository.js";
import { RenterRepository } from "../src/modules/renter/renter.repository.js";

afterEach(() => vi.restoreAllMocks());

describe("integrated renter list contract", () => {
  it.each([" Alice ", "EXAMPLE@MAIL", "a.*(b)", "   "])("shares the same safe filter for data and counts: %s", async (search) => {
    const repository = new RenterRepository() as any;
    const aggregate = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 12 }]);
    repository.model = { aggregate };
    await repository.findAllWithListingCount({ page: 2, limit: 5, search }, "active");
    const data = aggregate.mock.calls[0][0];
    const count = aggregate.mock.calls[1][0];
    expect(data[0]).toEqual(count[0]);
    expect(data[0].$match.accountStatus).toBe("active");
    expect(data).toContainEqual({ $skip: 5 });
    expect(data).toContainEqual({ $limit: 5 });
    if (search.trim()) {
      expect(data[0].$match.$or[0].fullName.$options).toBe("i");
      const regex = new RegExp(data[0].$match.$or[0].fullName.$regex, "i");
      expect(regex.test(search.trim())).toBe(true);
      if (search === "a.*(b)") 
        expect(regex.test("axyzb")).toBe(false);
    }
    else {
      expect(data[0].$match.$or).toBeUndefined();
    }
    const lookup = data.find((stage: any) => stage.$lookup?.as === "registrationUser");
    expect(lookup.$lookup).toMatchObject({ from: "users", localField: "userId" });
    expect(data.find((stage: any) => stage.$addFields?.registrationDate).$addFields.registrationDate.$ifNull[1]).toBeNull();
  });
});

describe("owner match atomic write boundary", () => {
  it("guards both fee updates and new owner matches on stored Upcoming scope", async () => {
    const repository = new PreMarketRepository() as any;
    const update = vi.fn().mockReturnValue({ exec: async () => null });
    repository.model = { findOneAndUpdate: update };
    const result = await repository.addOwnerRepresentationMatch("507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012", {}, "message", "Upcoming", "Talk to Renter First");
    expect(result).toBeNull();
    expect(update).toHaveBeenCalledTimes(2);
    for (const call of update.mock.calls) expect(call[0]).toMatchObject({ scope: "Upcoming", isActive: true });
  });
});
