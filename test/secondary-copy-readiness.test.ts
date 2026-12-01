import { afterEach, describe, expect, it, vi } from "vitest";

import type { IEmailTransporter } from "../src/services/email.types.js";

import { configuredSecondaryCopyOutbox } from "../src/services/secondary-copy-outbox.service.js";

afterEach(() => vi.unstubAllEnvs());

describe("secondary copy configuration readiness", () => {
  it.each(["active", "encryption", "identity", "retention"])("fails closed for invalid %s configuration", (invalid) => {
    const syntheticKey = Buffer.alloc(32, 1).toString("base64");
    vi.stubEnv("SECONDARY_COPY_ACTIVE_KEY_VERSION", invalid === "active" ? "" : "synthetic");
    vi.stubEnv("SECONDARY_COPY_KEYS", JSON.stringify({ synthetic: invalid === "encryption" ? "invalid" : syntheticKey }));
    vi.stubEnv("SECONDARY_COPY_IDENTITY_KEY", invalid === "identity" ? "invalid" : syntheticKey);
    vi.stubEnv("SECONDARY_COPY_RETENTION_HOURS", invalid === "retention" ? "0" : "24");
    const send = vi.fn();
    expect(() => configuredSecondaryCopyOutbox({ send } as unknown as IEmailTransporter)).toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});
