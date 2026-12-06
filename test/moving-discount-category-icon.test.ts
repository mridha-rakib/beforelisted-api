import { describe, expect, it, vi } from "vitest";

import { CATEGORY_ICON_MAX_BYTES, validateCategoryIcon } from "../src/modules/moving-discounts/category-icon.js";
import { MovingDiscountService } from "../src/modules/moving-discounts/moving-discounts.service.js";

const storage = vi.hoisted(() => ({ uploadFile: vi.fn() }));
vi.mock("@/services/s3.service", () => ({
  S3Service: class { uploadFile = storage.uploadFile; },
}));

describe("moving discount category icons", () => {
  const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

  it("accepts matching PNG, JPEG and WebP signatures and rejects SVG, mismatches and oversize files", () => {
    expect(validateCategoryIcon(png, "image/png")).toBe("png");
    expect(validateCategoryIcon(Buffer.from([0xFF, 0xD8, 0xFF]), "image/jpeg")).toBe("jpg");
    expect(validateCategoryIcon(Buffer.from("RIFF1234WEBP"), "image/webp")).toBe("webp");
    expect(() => validateCategoryIcon(Buffer.from("<svg></svg>"), "image/svg+xml")).toThrow();
    expect(() => validateCategoryIcon(png, "image/jpeg")).toThrow();
    expect(() => validateCategoryIcon(Buffer.alloc(CATEGORY_ICON_MAX_BYTES + 1), "image/png")).toThrow();
    expect(() => validateCategoryIcon(Buffer.alloc(0), "image/png")).toThrow();
  });

  it("stores the uploaded URL on the requested existing category and supports replacement", async () => {
    const service = new MovingDiscountService() as any;
    storage.uploadFile.mockReset().mockResolvedValue({ url: "https://storage.example/icon.png", key: "icon-key" });
    service.categoryRepo = {
      getCategoryById: vi.fn().mockResolvedValue({ _id: "category-a", iconUrl: "https://storage.example/old.png" }),
      updateCategory: vi.fn().mockResolvedValue({ _id: "category-a", iconUrl: "https://storage.example/icon.png" }),
    };
    const result = await service.uploadCategoryIcon("category-a", "admin-a", png, "image/png");
    expect(result.iconUrl).toBe("https://storage.example/icon.png");
    expect(service.categoryRepo.updateCategory).toHaveBeenCalledWith("category-a", { iconUrl: result.iconUrl }, "admin-a");
    expect(storage.uploadFile).toHaveBeenCalledWith(png, expect.stringMatching(/^[a-f0-9]{32}\.png$/), "image/png", "uploads/moving-discounts/categories/category-a");
  });

  it("does not upload when the category is missing or the image is invalid", async () => {
    const service = new MovingDiscountService() as any;
    storage.uploadFile.mockReset();
    service.categoryRepo = { getCategoryById: vi.fn().mockResolvedValue(null) };
    await expect(service.uploadCategoryIcon("missing", "admin-a", png, "image/png")).rejects.toThrow();
    await expect(service.uploadCategoryIcon("missing", "admin-a", Buffer.from("<svg/>"), "image/svg+xml")).rejects.toThrow();
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });
});
