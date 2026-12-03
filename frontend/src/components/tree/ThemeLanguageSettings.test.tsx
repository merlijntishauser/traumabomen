import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ThemeLanguageSettings } from "./ThemeLanguageSettings";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string) => k,
    i18n: { language: "en", changeLanguage: vi.fn() },
  }),
}));

describe("ThemeLanguageSettings", () => {
  it("marks the Dutch language name with its own language", () => {
    render(<ThemeLanguageSettings />);
    expect(screen.getByText("Nederlands")).toHaveAttribute("lang", "nl");
  });

  it("exposes a named group for theme, text size and language", () => {
    render(<ThemeLanguageSettings />);
    for (const name of ["settings.theme", "settings.textSize", "settings.language"]) {
      expect(screen.getByRole("group", { name })).toBeInTheDocument();
    }
  });
});
