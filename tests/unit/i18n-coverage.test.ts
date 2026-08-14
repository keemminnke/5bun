import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mt } from "@/lib/i18n-merchant";
import { LOCALES } from "@/lib/types";

/**
 * The toggle promise, enforced.
 *
 * Screens are translated by keying on the Korean source string, which makes an
 * untranslated string invisible: it falls back to Korean and the page still renders.
 * That is the right runtime behaviour and the wrong thing to ship silently — so this
 * walks the source for every `t("…")` / `mt(locale, "…")` call and fails if any Korean
 * key has no English or Chinese entry.
 */

const CALL = /\bm?t\(\s*(?:locale,\s*)?"((?:[^"\\]|\\.)*)"\s*\)/g;
const HANGUL = /[가-힣]/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry) ? [full] : [];
  });
}

function korokeys(): Map<string, string[]> {
  const keys = new Map<string, string[]>();
  for (const file of sourceFiles("src")) {
    if (file.endsWith("i18n-merchant.ts")) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(CALL)) {
      const key = match[1];
      if (!HANGUL.test(key)) continue;
      const seen = keys.get(key) ?? [];
      seen.push(file);
      keys.set(key, seen);
    }
  }
  return keys;
}

describe("pressing the toggle changes everything", () => {
  const keys = korokeys();

  it("finds the translated strings to check", () => {
    // a floor, so a refactor that renames the helper cannot make this suite vacuous
    expect(keys.size).toBeGreaterThan(200);
  });

  it.each(LOCALES.filter((locale) => locale !== "ko"))(
    "leaves nothing in Korean when the reader chose %s",
    (locale) => {
      const untranslated: string[] = [];
      for (const [key, files] of keys) {
        const translated = mt(locale, key);
        // an identical string means the table had no entry and fell back to Korean
        if (translated === key) untranslated.push(`${key}  ← ${files[0]}`);
      }
      expect(untranslated).toEqual([]);
    },
  );

  /**
   * Names are not translated — a shop's sign, a product's label and a person's name
   * stay as they are written. Anything else in Hangul inside a finished translation is
   * a half-done sentence, so the allowlist is spelled out rather than the rule relaxed.
   */
  const PROPER_NOUNS = ["지원"];

  it("leaves no half-translated sentence behind", () => {
    const leaks: string[] = [];
    for (const locale of ["en", "zh"] as const) {
      for (const key of keys.keys()) {
        const translated = mt(locale, key);
        if (translated === key) continue;
        const stripped = PROPER_NOUNS.reduce(
          (text, noun) => text.split(noun).join(""),
          translated,
        );
        if (HANGUL.test(stripped)) leaks.push(`${locale}: ${translated}`);
      }
    }
    expect(leaks).toEqual([]);
  });
});
