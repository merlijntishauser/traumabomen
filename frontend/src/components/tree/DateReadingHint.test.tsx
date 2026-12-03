import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecryptedPerson } from "../../hooks/useTreeData";
import { DateReadingHint } from "./DateReadingHint";

const sentenceSpy = vi.hoisted(() => vi.fn());
const i18nState = vi.hoisted(() => ({
  i18n: { language: "nl" } as { language: string } | undefined,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: i18nState.i18n }),
}));

vi.mock("../../lib/dateReadingSentence", () => ({
  dateReadingSentence: (...args: unknown[]) => sentenceSpy(...args),
}));

function person(id: string, name: string, birth_year: number | null): DecryptedPerson {
  return { id, name, birth_year } as DecryptedPerson;
}

describe("DateReadingHint", () => {
  beforeEach(() => {
    sentenceSpy.mockReset();
    sentenceSpy.mockReturnValue("Read as 1985");
    i18nState.i18n = { language: "nl" };
  });

  it("shows the sentence in a polite live region", () => {
    render(<DateReadingHint id="hint-1" text="'85" personIds={[]} allPersons={new Map()} />);
    const hint = screen.getByText("Read as 1985");
    expect(hint).toHaveAttribute("id", "hint-1");
    expect(hint).toHaveAttribute("aria-live", "polite");
  });

  it("keeps an empty live region mounted when the text has no reading", () => {
    sentenceSpy.mockReturnValue(null);
    const { container } = render(
      <DateReadingHint id="hint-1" text="whenever" personIds={[]} allPersons={new Map()} />,
    );
    const region = container.querySelector("#hint-1");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toBeEmptyDOMElement();
  });

  it("fills the same live region element when a reading appears", () => {
    sentenceSpy.mockReturnValue(null);
    const { container, rerender } = render(
      <DateReadingHint id="hint-1" text="" personIds={[]} allPersons={new Map()} />,
    );
    const region = container.querySelector("#hint-1");
    sentenceSpy.mockReturnValue("Read as 1985");
    rerender(<DateReadingHint id="hint-1" text="'85" personIds={[]} allPersons={new Map()} />);
    expect(container.querySelector("#hint-1")).toBe(region);
    expect(region).toHaveTextContent("Read as 1985");
  });

  it("passes the people it knows and skips ids missing from the tree", () => {
    const allPersons = new Map([["a", person("a", "Anna", 1950)]]);
    render(
      <DateReadingHint id="h" text="at 12" personIds={["a", "ghost"]} allPersons={allPersons} />,
    );
    expect(sentenceSpy).toHaveBeenCalledWith(
      "at 12",
      [{ name: "Anna", birthYear: 1950 }],
      expect.any(Function),
      "nl",
    );
  });

  it("falls back to English when i18n is not ready", () => {
    i18nState.i18n = undefined;
    render(<DateReadingHint id="h" text="'85" personIds={[]} allPersons={new Map()} />);
    expect(sentenceSpy.mock.calls[0][3]).toBe("en");
  });
});
