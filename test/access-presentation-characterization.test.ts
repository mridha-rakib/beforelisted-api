import { describe, expect, it } from "vitest";

import { AgentAccessPresentation } from "../src/modules/pre-market/pre-market-access-presentation.js";

describe("access response characterization", () => {
  const presenter = new AgentAccessPresentation();
  it("does not grant renter contact access from an owner match", () => {
    expect(presenter.buildAgentAccessSummary({ representation_type: "owner_representation", status: "approved" } as never, false)).toMatchObject({ grantAccessStatus: "Available", accessType: "none", canSeeRenterInfo: false });
  });
  it("keeps pending matching status distinct from granted access", () => {
    const pending = { representation_type: "renter_representation", status: "pending" } as never;
    expect(presenter.hasAgentMatchedStatus(pending)).toBe(true);
    expect(presenter.hasAgentMatchedAccess(pending)).toBe(false);
  });
  it("models the R-223908 raw/display distinction without rewriting stored scope", () => {
    const fixture = { scope: "All Market", qualifyingAllMarketMatch: true };
    expect(presenter.resolveAgentVisibleScope(fixture.scope, fixture.qualifyingAllMarketMatch)).toBe("Upcoming (M)");
    expect(presenter.resolveAgentVisibleScope(fixture.scope, false)).toBe("All Market");
    expect(fixture.scope).toBe("All Market");
  });
});
