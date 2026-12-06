import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { RenterModel } from "../src/modules/renter/renter.model.js";

describe("renter marketing preference", () => {
  const renter = () => new RenterModel({
    userId: new Types.ObjectId(),
    fullName: "Synthetic Renter",
    email: "renter@example.invalid",
  });

  it("defaults marketing to Active without changing existing email preferences", () => {
    const profile = renter();
    expect(profile.marketing_emails).toBe("Active");
    expect(profile.emailSubscriptionEnabled).toBe(true);
    profile.marketing_emails = "Unsubscribed";
    profile.marketing_unsubscribed_source = "Renter";
    profile.marketing_unsubscribed_date = new Date("2026-01-01T00:00:00Z");
    expect(profile.validateSync()).toBeUndefined();
    expect(profile.emailSubscriptionEnabled).toBe(true);
  });

  it("rejects unsupported marketing statuses and unsubscribe sources", () => {
    const profile = renter();
    profile.set("marketing_emails", "invalid");
    profile.set("marketing_unsubscribed_source", "invalid");
    const errors = profile.validateSync()?.errors;
    expect(errors?.marketing_emails).toBeDefined();
    expect(errors?.marketing_unsubscribed_source).toBeDefined();
  });
});
