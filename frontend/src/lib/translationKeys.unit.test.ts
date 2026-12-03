import { describe, expect, it } from "vitest";
import en from "../../public/locales/en/translation.json";
import nl from "../../public/locales/nl/translation.json";

// Every source file except tests, as text. Literal keys passed to t("...") must
// exist in the English file, or the UI shows the raw key.
const sources = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/** i18next resolves a counted key through its plural forms (key_one, key_other). */
function hasString(key: string): boolean {
  return key in en || `${key}_other` in en;
}

const LITERAL_KEY = /\bt\(\s*"([A-Za-z0-9_.]+)"/g;

function literalKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  for (const [file, text] of Object.entries(sources)) {
    for (const match of text.matchAll(LITERAL_KEY)) keys.set(match[1], file);
  }
  return keys;
}

describe("translation keys", () => {
  it("finds the literal keys in the source", () => {
    expect(literalKeys().size).toBeGreaterThan(100);
  });

  it("has an English string for every literal key used in the source", () => {
    const missing = [...literalKeys()]
      .filter(([key]) => !hasString(key))
      .map(([key, file]) => `${file}: ${key}`);
    expect(missing).toEqual([]);
  });

  it("keeps the English and Dutch files in lockstep", () => {
    expect(Object.keys(nl).filter((k) => !(k in en))).toEqual([]);
    expect(Object.keys(en).filter((k) => !(k in nl))).toEqual([]);
  });
});
