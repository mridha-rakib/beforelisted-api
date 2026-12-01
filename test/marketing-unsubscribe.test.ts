import express from "express";
import { Types } from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { errorHandler } from "../src/middlewares/error-handler.middleware.js";
import { adminReactivateMarketing, adminUnsubscribeFromMarketing, createMarketingUnsubscribeLink, createMarketingUnsubscribeToken, unsubscribeFromMarketing } from "../src/modules/renter/marketing-unsubscribe.js";
import { RenterController } from "../src/modules/renter/renter.controller.js";
import { RenterModel } from "../src/modules/renter/renter.model.js";
import renterRoutes from "../src/modules/renter/renter.route.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("marketing unsubscribe", () => {
  it("creates a fragment link and updates only the signed renter with an idempotent filter", async () => {
    vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "synthetic-secret-for-testing-only-123456789");
    vi.stubEnv("MARKETING_UNSUBSCRIBE_PAGE_URL", "https://example.invalid/marketing/unsubscribe");
    const id = new Types.ObjectId().toString();
    const link = new URL(createMarketingUnsubscribeLink(id));
    expect(link.search).toBe("");
    const token = new URLSearchParams(link.hash.slice(1)).get("token")!;
    const update = vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    await unsubscribeFromMarketing(token);
    await unsubscribeFromMarketing(token);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update.mock.calls[0][0]).toMatchObject({
      _id: id,
      isDeleted: false,
      $nor: [{ marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter" }],
    });
    expect(update.mock.calls[0][1]).toMatchObject({ $set: {
      marketing_emails: "Unsubscribed",
      marketing_unsubscribed_source: "Renter",
      marketing_unsubscribed_date: expect.any(Date),
    } });
  });

  it("rejects tampered tokens without touching persistence", async () => {
    vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "synthetic-secret-for-testing-only-123456789");
    const token = createMarketingUnsubscribeToken(new Types.ObjectId().toString());
    const update = vi.spyOn(RenterModel, "updateOne");
    await expect(unsubscribeFromMarketing(`${token}x`)).rejects.toThrow("Invalid unsubscribe link");
    expect(update).not.toHaveBeenCalled();
  });

  it("does not expose a predictable renter ID and uses fresh random nonces", () => {
    vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "synthetic-secret-for-testing-only-123456789");
    const id = new Types.ObjectId().toString();
    const first = createMarketingUnsubscribeToken(id);
    const second = createMarketingUnsubscribeToken(id);
    expect(first).not.toBe(second);
    expect(Buffer.from(first, "base64url").toString("utf8")).not.toContain(id);
  });

  it("fails closed without a configured signing secret", async () => {
    vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "");
    const update = vi.spyOn(RenterModel, "updateOne");
    await expect(unsubscribeFromMarketing("invalid")).rejects.toThrow("not configured");
    expect(update).not.toHaveBeenCalled();
  });

  it("accepts a valid opt-out without a logged-in session", async () => {
    vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "synthetic-secret-for-testing-only-123456789");
    const token = createMarketingUnsubscribeToken(new Types.ObjectId().toString());
    const update = vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    const app = express();
    app.use(express.json(), renterRoutes);
    const response = await request(app).post("/marketing/unsubscribe").send({ token });
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledOnce();
  });

  it("requires an admin session before changing another renter", async () => {
    const update = vi.spyOn(RenterModel, "updateOne");
    const app = express();
    app.use(express.json(), renterRoutes);
    app.use(errorHandler);
    const response = await request(app).post(`/admin/renters/${new Types.ObjectId()}/marketing-unsubscribe`);
    expect(response.status).toBe(401);
    expect(update).not.toHaveBeenCalled();
  });

  it("uses an atomic filter that protects renter-originated opt-outs", async () => {
    const update = vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    const id = new Types.ObjectId().toString();
    await adminUnsubscribeFromMarketing(id);
    expect(update.mock.calls[0][0]).toMatchObject({ _id: id, marketing_unsubscribed_source: { $ne: "Renter" } });
    expect(update.mock.calls[0][1]).toMatchObject({ $set: { marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Admin", marketing_unsubscribed_date: expect.any(Date) } });
  });

  it("passes the route renter ID to the admin update", async () => {
    const update = vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    const id = new Types.ObjectId().toString();
    const app = express();
    app.post("/:renterId", new RenterController().adminUnsubscribeMarketing);
    app.use(errorHandler);
    const response = await request(app).post(`/${id}`);
    expect(response.status).toBe(200);
    expect(update.mock.calls[0][0]).toMatchObject({ _id: id });
  });

  it("reactivates only admin-originated opt-outs and clears their metadata atomically", async () => {
    const id = new Types.ObjectId().toString();
    const update = vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    await adminReactivateMarketing(id);
    expect(update.mock.calls[0][0]).toMatchObject({ _id: id, isDeleted: false, marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Admin" });
    expect(update.mock.calls[0][1]).toEqual({ $set: { marketing_emails: "Active" }, $unset: { marketing_unsubscribed_source: "", marketing_unsubscribed_date: "" } });
  });

  it("rejects reactivation when the admin-origin filter does not match", async () => {
    vi.spyOn(RenterModel, "updateOne").mockResolvedValue({ modifiedCount: 0 } as never);
    await expect(adminReactivateMarketing(new Types.ObjectId().toString())).rejects.toThrow("could not be updated");
  });

  it("requires an admin session for reactivation", async () => {
    const update = vi.spyOn(RenterModel, "updateOne");
    const app = express();
    app.use(express.json(), renterRoutes, errorHandler);
    const response = await request(app).post(`/admin/renters/${new Types.ObjectId()}/marketing-reactivate`);
    expect(response.status).toBe(401);
    expect(update).not.toHaveBeenCalled();
  });
});
