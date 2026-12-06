import { describe, expect, it, vi } from "vitest";

import { authMiddleware } from "../src/middlewares/auth.middleware.js";
import movingDiscountRouter from "../src/modules/moving-discounts/moving-discounts.route.js";

describe("category icon upload authorization", () => {
  it("requires token verification and Admin authorization before multipart handling", () => {
    const route = movingDiscountRouter.stack.find(layer => layer.route?.path === "/admin/categories/:id/icon")?.route;
    expect(route).toBeDefined();
    const handlers = route!.stack.map(layer => layer.handle);
    expect(handlers[0]).toBe(authMiddleware.verifyToken);
    const next = vi.fn();
    handlers[1]({ user: { role: "Agent", userId: "agent" } } as any, {} as any, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    next.mockClear();
    handlers[1]({ user: { role: "Admin", userId: "admin" } } as any, {} as any, next);
    expect(next).toHaveBeenCalledWith();
  });
});
