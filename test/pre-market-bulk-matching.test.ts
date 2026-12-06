import { describe, expect, it, vi } from "vitest";

import { matchRequestsSequentially } from "../src/modules/pre-market/pre-market-bulk-matching.js";

describe("characterized bulk matching boundary", () => {
  it("attempts each nonempty identity once and preserves per-item failures", async () => {
    const match = vi.fn(async (id: string) => {
      if (id === "rejected") 
        throw new Error("Not authorized");
      return { requestId: id };
    });
    expect(await matchRequestsSequentially(["one", "", "rejected", "one", "two"], match)).toEqual({
      matched: [{ requestId: "one", result: { requestId: "one" } }, { requestId: "two", result: { requestId: "two" } }],
      failed: [{ requestId: "rejected", message: "Not authorized" }],
    });
    expect(match.mock.calls.map(([id]) => id)).toEqual(["one", "rejected", "two"]);
  });

  it("waits for each operation before beginning the next", async () => {
    let release!: () => void;
    const first = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started: string[] = [];
    const result = matchRequestsSequentially(["one", "two"], async (id) => {
      started.push(id);
      if (id === "one") 
        await first;
      return id;
    });
    expect(started).toEqual(["one"]);
    release();
    expect((await result).matched.map(item => item.result)).toEqual(["one", "two"]);
  });
});
