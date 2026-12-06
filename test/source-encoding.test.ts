// Guards against UTF-8 text re-encoded through Windows-1252 ("mojibake"),
// which Phase 10 refactoring introduced into user-facing change labels and an
// All Market Offer error message (an em dash became three Latin-1 characters).
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { RequestChangeFormatter } from "../src/modules/pre-market/pre-market-change-formatter.js";

const root = path.resolve(__dirname, "..");
// Byte sequences that only appear when UTF-8 punctuation is decoded as
// Windows-1252: dashes/quotes/ellipsis, arrows, math symbols, dingbats and
// accented Latin letters. Built from code points so this file never contains
// the sequences it searches for.
const MOJIBAKE_SIGNATURES = [
  [0xE2, 0x20AC],
  [0xE2, 0x2020],
  [0xE2, 0x02C6],
  [0xE2, 0x0153],
  [0xE2, 0x0161],
  [0xC3, 0xA9],
  [0xC3, 0xA8],
  [0xC3, 0xB1],
].map(codes => String.fromCharCode(...codes));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const fullPath = path.join(directory, entry);
    if (statSync(fullPath).isDirectory())
      return sourceFiles(fullPath);
    return /\.(?:cjs|js|mjs|ts)$/.test(entry) ? [fullPath] : [];
  });
}

describe("source text encoding", () => {
  it("contains no Windows-1252 mojibake in API source, scripts or tests", () => {
    const offenders = ["src", "scripts", "test"]
      .flatMap(directory => sourceFiles(path.join(root, directory)))
      .filter((file) => {
        const text = readFileSync(file, "utf8");
        return MOJIBAKE_SIGNATURES.some(signature => text.includes(signature));
      })
      .map(file => path.relative(root, file));
    expect(offenders).toEqual([]);
  });

  it("renders change labels with a real em dash", () => {
    const formatter = new RequestChangeFormatter();
    expect(formatter.formatChangedFieldValue("shareConsent", true)).toBe("Yes — consent given to share with other NY real estate agents");
    expect(formatter.formatChangedFieldValue("scope", "All Market")).toBe("All Market — full publicly advertised rentals + BeforeListed");
    expect(formatter.formatChangedFieldValue("scope", "Upcoming")).toBe("BeforeListed only — upcoming rentals not publicly advertised");
  });
});
