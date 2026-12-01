import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";

import { ExcelService } from "../src/services/excel.service.js";

describe("marketing preference in renter requests report", () => {
  it("appends the current preference and defaults missing historical values to Active", async () => {
    const service = Object.create(ExcelService.prototype) as any;
    service.renterRepository = {
      findAllForPreMarketExcel: vi.fn().mockResolvedValue([
        { fullName: "Synthetic One", email: "one@example.invalid", createdAt: new Date("2026-01-01") },
        { fullName: "Synthetic Two", email: "two@example.invalid", marketing_emails: "Unsubscribed", createdAt: new Date("2026-01-01") },
      ]),
    };
    const buffer = await service.generateConsolidatedPreMarketExcel();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.getWorksheet("All Requests")!;
    expect(sheet.getCell("AA1").value).toBe("Created Date");
    expect(sheet.getCell("AB1").value).toBe("Marketing Emails");
    expect(sheet.getCell("AB2").value).toBe("Active");
    expect(sheet.getCell("AB3").value).toBe("Unsubscribed");
    expect(sheet.getCell("AC1").value).toBe("Register Date");
    expect(sheet.autoFilter).toBe("A1:AC3");
  });
});
