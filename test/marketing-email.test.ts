import { afterEach, describe, expect, it, vi } from "vitest";

import { RenterModel } from "../src/modules/renter/renter.model.js";
import { sendMarketingEmail } from "../src/services/marketing-email.service.js";

const state = vi.hoisted(() => ({ send: vi.fn(), create: vi.fn() }));
vi.mock("@/services/email.transporter", () => ({
  createEmailTransporter: state.create,
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  state.send.mockReset();
  state.create.mockReset();
});

function setup(marketingEmails?: string) {
  vi.stubEnv("POSTMARK_MARKETING_STREAM", "synthetic-broadcast");
  vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "synthetic-secret-for-testing-only-123456789");
  vi.stubEnv("MARKETING_UNSUBSCRIBE_PAGE_URL", "https://example.invalid/marketing/unsubscribe");
  const lean = vi.fn().mockResolvedValue({ email: "renter@example.invalid", marketing_emails: marketingEmails });
  vi.spyOn(RenterModel, "findOne").mockReturnValue({ lean } as never);
  state.send.mockResolvedValue({ error: null });
  state.create.mockReturnValue({ send: state.send });
}

describe("marketing delivery foundation", () => {
  it("does not activate when custom mode and one-click settings are supplied", async () => {
    setup("Active");
    vi.stubEnv("POSTMARK_MARKETING_UNSUBSCRIBE_MODE", "custom");
    vi.stubEnv("MARKETING_UNSUBSCRIBE_ONE_CLICK_URL", "https://api.example.invalid/api/v1/renter/marketing/one-click");
    await expect(sendMarketingEmail("507f1f77bcf86cd799439011", { subject: "Synthetic", html: "Synthetic" })).rejects.toThrow("disabled pending unsubscribe integration");
    expect(state.create).not.toHaveBeenCalled();
  });
  it("does not treat custom-mode configuration as approval or activation", async () => {
    setup("Active");
    vi.stubEnv("POSTMARK_MARKETING_UNSUBSCRIBE_MODE", "custom");
    vi.stubEnv("MARKETING_UNSUBSCRIBE_ONE_CLICK_URL", "https://api.example.invalid/api/v1/renter/marketing/one-click");
    await expect(sendMarketingEmail("507f1f77bcf86cd799439011", { subject: "Example", html: "Example" })).rejects.toThrow("disabled pending unsubscribe integration");
    expect(state.create).not.toHaveBeenCalled();
  });
  it.each([undefined, "Active"])("blocks delivery for %s until unsubscribe integration is resolved", async (status) => {
    setup(status);
    await expect(sendMarketingEmail("507f1f77bcf86cd799439011", { subject: "Example", html: "<body><p>Example</p></body>" })).rejects.toThrow("disabled pending unsubscribe integration");
    expect(state.create).not.toHaveBeenCalled();
  });

  it("suppresses unsubscribed or invalid preferences before creating a transporter", async () => {
    setup("Unsubscribed");
    expect(await sendMarketingEmail("507f1f77bcf86cd799439011", { subject: "Example", html: "Example" })).toEqual({ outcome: "suppressed" });
    expect(state.create).not.toHaveBeenCalled();
  });

  it("fails closed when the marketing stream is the transactional stream", async () => {
    setup("Active");
    vi.stubEnv("POSTMARK_MARKETING_STREAM", "outbound");
    await expect(sendMarketingEmail("507f1f77bcf86cd799439011", { subject: "Example", html: "Example" })).rejects.toThrow("not safely configured");
    expect(state.create).not.toHaveBeenCalled();
  });
});
