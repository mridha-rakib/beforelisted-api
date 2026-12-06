import { describe, expect, it } from "vitest";

import { createCorsOriginPolicy } from "../src/config/cors-policy.js";
import { RequestChangeFormatter } from "../src/modules/pre-market/pre-market-change-formatter.js";
import { AgentRequestFilters } from "../src/modules/pre-market/pre-market-request-filters.js";

describe("extracted request rules", () => {
  it("retains valid filters while rejecting invalid bedrooms", () => {
    const rules = new AgentRequestFilters();
    expect(rules.parseCsvQueryValue(" Studio, 2BR ")).toEqual(["Studio", "2BR"]);
    expect(rules.buildAgentRequestFilter({ bedrooms: "invalid" })).not.toHaveProperty("bedrooms");
  });
  it("ignores object key order when summarizing changes", () => {
    const formatter = new RequestChangeFormatter();
    expect(formatter.areValuesEqual({ min: 1, max: 2 }, { max: 2, min: 1 })).toBe(true);
    expect(formatter.formatChangedFieldValue("visibility", "PRIVATE")).toBe("Private");
  });
});

describe("configured CORS policy", () => {
  it("allows configured origins and excludes implicit previews and tunnels in production", () => {
    const policy = createCorsOriginPolicy("https://client.example", "https://admin.example", "production");
    expect(policy("https://admin.example")).toBe(true);
    expect(policy("https://random.ngrok.app")).toBe(false);
    expect(policy("http://localhost:3000")).toBe(false);
    expect(policy("https://admin.example.evil.test")).toBe(false);
  });
});
