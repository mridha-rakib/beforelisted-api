import ExcelJS from "exceljs";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { swaggerSpec } from "../src/config/swagger.config.js";

// Regression coverage for the Phase 10 Task 1 dependency remediation:
// - firebase-admin and the direct glob dependency were removed as unused;
// - swagger-jsdoc's exact glob pin is overridden to the patched glob 14 line;
// - ExcelJS's uuid@8 is overridden to the patched, CommonJS-compatible uuid 11.1.1.
const root = path.resolve(__dirname, "..");
const requireFrom = (file: string) => createRequire(require.resolve(file));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory())
      return sourceFiles(full);
    return /\.(?:ts|js|mjs|cjs)$/.test(name) ? [full] : [];
  });
}

describe("dependency remediation compatibility", () => {
  it("keeps removed direct dependencies out of application source", () => {
    const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    expect(manifest.dependencies["firebase-admin"]).toBeUndefined();
    expect(manifest.dependencies.glob).toBeUndefined();
    const importPattern = /(?:from|require\(|import\()\s*["'](?:firebase-admin|@google-cloud\/[\w.-]+|glob)(?:\/[\w./-]*)?["']/;
    const offenders = ["src", "scripts"].flatMap(d => sourceFiles(path.join(root, d))).filter(file => importPattern.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("resolves swagger-jsdoc to a glob release exposing the sync API it calls", () => {
    const glob = requireFrom("swagger-jsdoc/src/utils.js")("glob");
    const version = requireFrom("swagger-jsdoc/src/utils.js")("glob/package.json").version as string;
    expect(Number(version.split(".")[0])).toBeGreaterThanOrEqual(14);
    expect(typeof glob.sync).toBe("function");
    expect(glob.sync("package.json", { cwd: root })).toEqual(["package.json"]);
  });

  it("still builds the configured OpenAPI document", () => {
    const spec = swaggerSpec as { openapi?: string; paths?: Record<string, unknown> };
    expect(spec.openapi).toMatch(/^3\./);
    expect(Object.keys(spec.paths ?? {}).length).toBeGreaterThan(0);
  });

  it("resolves ExcelJS to a patched uuid exposing v4", () => {
    const req = requireFrom("exceljs/lib/xlsx/xform/sheet/cf-ext/cf-rule-ext-xform.js");
    expect(req("uuid/package.json").version).toBe("11.1.1");
    expect(req("uuid").v4()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("round-trips a workbook whose conditional-format extension uses uuid", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Synthetic");
    sheet.addRows([[1], [2], [3]]);
    sheet.addConditionalFormatting({
      ref: "A1:A3",
      rules: [{ type: "dataBar", priority: 1, cfvo: [{ type: "min" }, { type: "max" }] } as never],
    });
    const buffer = await workbook.xlsx.writeBuffer();
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buffer as ArrayBuffer);
    expect(loaded.getWorksheet("Synthetic")?.getCell("A3").value).toBe(3);
  });
});
