// NOT EXECUTED: synthetic HTTP/database mocks only.
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { marketingOneClickRouter } from "../src/modules/renter/marketing-one-click.route.js";
import { createMarketingUnsubscribeToken } from "../src/modules/renter/marketing-unsubscribe.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";
import { marketingUnsubscribeHeaders } from "../src/services/marketing-unsubscribe-headers.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs(); 
});
function setup() {
  vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "synthetic-only-unsubscribe-secret-123456789");
  vi.stubEnv("MARKETING_UNSUBSCRIBE_ONE_CLICK_URL", "https://api.example.invalid/api/v1/renter/marketing/one-click");
  vi.stubEnv("POSTMARK_MARKETING_UNSUBSCRIBE_MODE", "custom");
  const token = createMarketingUnsubscribeToken("507f1f77bcf86cd799439011");
  const app = express();
  app.use("/one-click", marketingOneClickRouter);
  const update = vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
  return { token, app, update };
}
describe("RFC8058 marketing endpoint and header preparation", () => {
  it("accepts repeated form POSTs without a session and mutates only marketing fields", async () => {
    const { token, app, update } = setup();
    for (let i = 0; i < 2; i++) expect((await request(app).post(`/one-click?token=${token}`).type("form").send({ "List-Unsubscribe": "One-Click" })).status).toBe(200);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update.mock.calls[0][0]).toMatchObject({ $nor: [{ marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter" }] });
    const changes = update.mock.calls[0][1] as { $set: Record<string, unknown> };
    expect(Object.keys(changes.$set).sort()).toEqual(["marketing_emails", "marketing_unsubscribed_date", "marketing_unsubscribed_source"]);
    expect(changes.$set).not.toHaveProperty("emailSubscriptionEnabled");
  });
  it("accepts multipart one-click requests without redirection", async () => {
    const { token, app } = setup();
    const result = await request(app).post(`/one-click?token=${token}`).field("List-Unsubscribe", "One-Click");
    expect(result.status).toBe(200);
    expect(result.headers.location).toBeUndefined();
  });
  it.each(["get", "head"] as const)("does not unsubscribe on %s", async (method) => {
    const { token, app, update } = setup();
    expect((await request(app)[method](`/one-click?token=${token}`)).status).toBe(405);
    expect(update).not.toHaveBeenCalled();
  });
  it.each(["", "invalid", "tampered"])("rejects missing, invalid or authenticated-token tampering: %s", async (kind) => {
    const { token, app, update } = setup();
    const bad = kind === "tampered" ? (token[0] === "A" ? "B" : "A") + token.slice(1) : kind;
    const result = await request(app).post(`/one-click?token=${bad}`).type("form").send({ "List-Unsubscribe": "One-Click" });
    expect(result.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
  it("rejects JSON or invalid action bodies before persistence", async () => {
    const { token, app, update } = setup();
    expect((await request(app).post(`/one-click?token=${token}`).send({ "List-Unsubscribe": "One-Click" })).status).toBe(415);
    expect((await request(app).post(`/one-click?token=${token}`).type("form").send({ "List-Unsubscribe": "other" })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
  it("produces both required headers with a non-fragment HTTPS bearer URL", () => {
    setup();
    const headers = marketingUnsubscribeHeaders("507f1f77bcf86cd799439011");
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    const url = new URL(headers["List-Unsubscribe"].slice(1, -1));
    expect(url.protocol).toBe("https:");
    expect(url.hash).toBe("");
    expect(url.searchParams.get("token")).toMatch(/^[\w-]+$/);
    expect(url.href).not.toContain("507f1f77bcf86cd799439011");
  });
  it.each(["", "managed"])("does not prepare custom headers for mode %s", (mode) => {
    setup();
    vi.stubEnv("POSTMARK_MARKETING_UNSUBSCRIBE_MODE", mode);
    expect(() => marketingUnsubscribeHeaders("507f1f77bcf86cd799439011")).toThrow("not configured");
  });
  it.each(["http://example.invalid/u", "https://example.invalid/u#token", "https://user:pass@example.invalid/u"])("rejects unsafe endpoint configuration %s", (url) => {
    setup();
    vi.stubEnv("MARKETING_UNSUBSCRIBE_ONE_CLICK_URL", url);
    expect(() => marketingUnsubscribeHeaders("507f1f77bcf86cd799439011")).toThrow();
  });
});
