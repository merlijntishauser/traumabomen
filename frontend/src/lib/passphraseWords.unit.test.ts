import { describe, expect, it, vi } from "vitest";
import { generatePassphrase } from "./passphraseWords";

vi.mock("./wordlists/eff-large.txt?raw", () => ({ default: "alpha\nbeta\ngamma\n" }));

describe("generatePassphrase with a damaged word list", () => {
  it("refuses a list that does not hold 7776 words", async () => {
    await expect(generatePassphrase("en")).rejects.toThrow("wrong length");
    await expect(generatePassphrase("nl")).rejects.toThrow("wrong length");
  });
});
