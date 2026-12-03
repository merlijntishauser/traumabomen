import { fireEvent, render as rtlRender, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppFooter } from "./AppFooter";

// Render inside a real router so react-router's Link handles clicks (it prevents
// the browser default internally, which jsdom cannot perform). Using the real
// Link avoids a hand-rolled preventDefault mock in the test.
const render = (ui: Parameters<typeof rtlRender>[0]) => rtlRender(ui, { wrapper: MemoryRouter });

let mockLanguage = "en";
let mockIsLoggedIn = true;
const mockChangeLanguage = vi.fn();
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string) => k,
    i18n: {
      get language() {
        return mockLanguage;
      },
      changeLanguage: mockChangeLanguage,
    },
  }),
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: { resource?: string } }) => (
    <span data-resource={values?.resource}>{i18nKey}</span>
  ),
}));

vi.mock("../lib/api", () => ({
  getAccessToken: () => (mockIsLoggedIn ? "stub" : null),
}));

vi.mock("./ThemeToggle", () => ({
  ThemeToggle: ({ className }: { className?: string }) => (
    <button type="button" className={className}>
      theme-toggle
    </button>
  ),
}));

vi.mock("./FeedbackModal", () => ({
  FeedbackModal: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="feedback-modal">
      <button type="button" onClick={onClose}>
        close
      </button>
    </div>
  ),
}));

describe("AppFooter", () => {
  afterEach(() => {
    mockLanguage = "en";
    mockIsLoggedIn = true;
  });

  it("renders without crashing", () => {
    const { container } = render(<AppFooter />);
    expect(container.querySelector("footer")).toBeTruthy();
  });

  it("contains the disclaimer text", () => {
    render(<AppFooter />);
    expect(screen.getByText("safety.footer.disclaimer")).toBeInTheDocument();
  });

  it("renders the mental health footer text", () => {
    render(<AppFooter />);
    expect(screen.getByText("mentalHealth.footer")).toBeInTheDocument();
  });

  it("renders lock button when onLock is provided", () => {
    const onLock = vi.fn();
    render(<AppFooter onLock={onLock} />);
    expect(screen.getByLabelText("safety.footer.lock")).toBeInTheDocument();
  });

  it("does not render lock button when onLock is not provided", () => {
    render(<AppFooter />);
    expect(screen.queryByLabelText("safety.footer.lock")).not.toBeInTheDocument();
  });

  it("renders feedback button with text label", () => {
    render(<AppFooter />);
    const btn = screen.getByLabelText("feedback.button");
    expect(btn).toBeInTheDocument();
    expect(btn.querySelector("span")).toBeTruthy();
    expect(btn.textContent).toContain("feedback.button");
    expect(btn.classList.contains("app-footer__btn--feedback")).toBe(true);
  });

  it("opens feedback modal on click", () => {
    render(<AppFooter />);
    expect(screen.queryByTestId("feedback-modal")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("feedback.button"));
    expect(screen.getByTestId("feedback-modal")).toBeInTheDocument();
  });

  it("closes feedback modal via onClose", () => {
    render(<AppFooter />);
    fireEvent.click(screen.getByLabelText("feedback.button"));
    expect(screen.getByTestId("feedback-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByText("close"));
    expect(screen.queryByTestId("feedback-modal")).not.toBeInTheDocument();
  });

  it("calls onLock when lock button is clicked", () => {
    const onLock = vi.fn();
    render(<AppFooter onLock={onLock} />);
    fireEvent.click(screen.getByLabelText("safety.footer.lock"));
    expect(onLock).toHaveBeenCalled();
  });

  it("hides feedback button when not authenticated", () => {
    mockIsLoggedIn = false;
    render(<AppFooter />);
    expect(screen.queryByLabelText("feedback.button")).not.toBeInTheDocument();
  });

  it("shows feedback button when authenticated", () => {
    mockIsLoggedIn = true;
    render(<AppFooter />);
    expect(screen.getByLabelText("feedback.button")).toBeInTheDocument();
  });

  it("renders the footer menu toggle", () => {
    render(<AppFooter />);
    expect(screen.getByLabelText("safety.footer.menu")).toBeInTheDocument();
  });

  it("opens and closes the footer menu popover on toggle", () => {
    const { container } = render(<AppFooter />);
    const toggle = screen.getByLabelText("safety.footer.menu");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector(".app-footer__menu")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelector(".app-footer__menu")).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector(".app-footer__menu")).toBeNull();
  });

  it("lists the options as menu items when open", () => {
    const { container } = render(<AppFooter onLock={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    const menu = container.querySelector(".app-footer__menu")!;
    const items = menu.querySelectorAll(".app-footer__menu-item");
    // language, theme, feedback, lock, privacy, learn, github, license
    expect(items.length).toBeGreaterThanOrEqual(7);
    expect(menu.querySelector('a[href="/privacy"]')).toBeTruthy();
    expect(menu.querySelector('a[href="/learn"]')).toBeTruthy();
    expect(menu.textContent).toContain("safety.footer.lock");
    expect(menu.textContent).toContain("feedback.button");
  });

  it("opens the feedback modal from the menu item and closes the menu", () => {
    const { container } = render(<AppFooter />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    const menu = container.querySelector(".app-footer__menu") as HTMLElement;
    const item = Array.from(menu.querySelectorAll("button")).find(
      (b) => b.textContent === "feedback.button",
    ) as HTMLElement;
    fireEvent.click(item);
    expect(screen.getByTestId("feedback-modal")).toBeInTheDocument();
    expect(container.querySelector(".app-footer__menu")).toBeNull();
  });

  it("locks from the menu item and closes the menu", () => {
    const onLock = vi.fn();
    const { container } = render(<AppFooter onLock={onLock} />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    const menu = container.querySelector(".app-footer__menu") as HTMLElement;
    const item = Array.from(menu.querySelectorAll("button")).find(
      (b) => b.textContent === "safety.footer.lock",
    ) as HTMLElement;
    fireEvent.click(item);
    expect(onLock).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".app-footer__menu")).toBeNull();
  });

  it("closes the menu when a menu link is followed", () => {
    const { container } = render(<AppFooter />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    const menu = container.querySelector(".app-footer__menu")!;
    expect(menu).toBeTruthy();
    // Follow a colophon link inside the popover.
    const privacy = menu.querySelector('a[href="/privacy"]') as HTMLElement;
    fireEvent.click(privacy);
    expect(container.querySelector(".app-footer__menu")).toBeNull();
  });

  it("closes the menu on a mousedown outside it", () => {
    const { container } = render(<AppFooter />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    expect(container.querySelector(".app-footer__menu")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(container.querySelector(".app-footer__menu")).toBeNull();
  });

  it("keeps the menu open on a mousedown inside the menu or on the toggle", () => {
    const { container } = render(<AppFooter />);
    const toggle = screen.getByLabelText("safety.footer.menu");
    fireEvent.click(toggle);
    const menu = container.querySelector(".app-footer__menu") as HTMLElement;
    fireEvent.mouseDown(menu);
    expect(container.querySelector(".app-footer__menu")).toBeTruthy();
    fireEvent.mouseDown(toggle);
    expect(container.querySelector(".app-footer__menu")).toBeTruthy();
  });

  it("closes the menu on Escape but not on other keys", () => {
    const { container } = render(<AppFooter />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    fireEvent.keyDown(document, { key: "Enter" });
    expect(container.querySelector(".app-footer__menu")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelector(".app-footer__menu")).toBeNull();
  });

  it("offers the language switch in the menu and closes it", () => {
    const { container } = render(<AppFooter />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    fireEvent.click(screen.getByText("Nederlands"));
    expect(mockChangeLanguage).toHaveBeenCalledWith("nl");
    expect(container.querySelector(".app-footer__menu")).toBeNull();
  });

  it("labels the menu language item English and switches back when the language is nl", () => {
    mockLanguage = "nl";
    render(<AppFooter />);
    fireEvent.click(screen.getByLabelText("safety.footer.menu"));
    fireEvent.click(screen.getByText("English"));
    expect(mockChangeLanguage).toHaveBeenCalledWith("en");
  });

  it("points to the Dutch support resource and genogram page when the language is nl", () => {
    mockLanguage = "nl";
    const { container } = render(<AppFooter />);
    expect(screen.getByText("mentalHealth.footer")).toHaveAttribute(
      "data-resource",
      "Wij zijn Mind",
    );
    expect(container.querySelector('a[href="/genogram-maken"]')).toBeTruthy();
  });

  it("falls back to the English resource for an unknown language", () => {
    mockLanguage = "fr";
    const { container } = render(<AppFooter />);
    expect(screen.getByText("mentalHealth.footer")).toHaveAttribute(
      "data-resource",
      "Crisis Text Line",
    );
    expect(container.querySelector('a[href="/genogram"]')).toBeTruthy();
  });

  it("renders a language toggle button", () => {
    render(<AppFooter />);
    expect(screen.getByText("NL")).toBeInTheDocument();
  });

  it("renders the theme toggle", () => {
    render(<AppFooter />);
    expect(screen.getByText("theme-toggle")).toBeInTheDocument();
  });

  it("toggles language when language button is clicked", () => {
    render(<AppFooter />);
    fireEvent.click(screen.getByText("NL"));
    expect(mockChangeLanguage).toHaveBeenCalledWith("nl");
  });

  it("shows EN button when language is nl", () => {
    mockLanguage = "nl";
    render(<AppFooter />);
    expect(screen.getByText("EN")).toBeInTheDocument();
  });

  it("renders privacy link in colophon", () => {
    render(<AppFooter />);
    const colophon = document.querySelector(".app-footer__colophon");
    expect(colophon?.textContent).toContain("nav.privacy");
  });

  it("renders GitHub link in colophon", () => {
    render(<AppFooter />);
    const githubLink = screen.getByText("GitHub");
    expect(githubLink.tagName).toBe("A");
    expect(githubLink).toHaveAttribute("href", "https://github.com/merlijntishauser/traumabomen");
  });

  it("renders copyright with current year in colophon", () => {
    render(<AppFooter />);
    const year = new Date().getFullYear().toString();
    const colophon = document.querySelector(".app-footer__colophon");
    expect(colophon).toBeTruthy();
    expect(colophon?.textContent).toContain(year);
    expect(colophon?.textContent).toContain("Merlijn Tishauser");
  });

  it("renders AGPL-3.0 license link in colophon", () => {
    render(<AppFooter />);
    const licenseLink = screen.getByText("AGPL-3.0");
    expect(licenseLink).toBeInTheDocument();
    expect(licenseLink.tagName).toBe("A");
    expect(licenseLink).toHaveAttribute(
      "href",
      "https://github.com/merlijntishauser/traumabomen/blob/main/LICENSE",
    );
    expect(licenseLink).toHaveAttribute("target", "_blank");
    expect(licenseLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows version and commit when both globals are set", () => {
    (globalThis as Record<string, unknown>).__APP_VERSION__ = "1.2.3";
    (globalThis as Record<string, unknown>).__APP_COMMIT__ = "abc1234";
    render(<AppFooter />);
    const version = document.querySelector(".app-footer__version");
    expect(version).toBeTruthy();
    expect(version?.textContent).toContain("1.2.3");
    expect(version?.textContent).toContain("abc1234");
    (globalThis as Record<string, unknown>).__APP_VERSION__ = "";
    (globalThis as Record<string, unknown>).__APP_COMMIT__ = "";
  });

  it("shows only version when commit is empty", () => {
    (globalThis as Record<string, unknown>).__APP_VERSION__ = "1.0.0";
    (globalThis as Record<string, unknown>).__APP_COMMIT__ = "";
    render(<AppFooter />);
    const version = document.querySelector(".app-footer__version");
    expect(version).toBeTruthy();
    expect(version?.textContent).toContain("1.0.0");
    expect(version?.textContent).not.toContain("(");
    (globalThis as Record<string, unknown>).__APP_VERSION__ = "";
  });

  it("shows only commit when version is empty", () => {
    (globalThis as Record<string, unknown>).__APP_VERSION__ = "";
    (globalThis as Record<string, unknown>).__APP_COMMIT__ = "def5678";
    render(<AppFooter />);
    const version = document.querySelector(".app-footer__version");
    expect(version).toBeTruthy();
    expect(version?.textContent).toContain("def5678");
    (globalThis as Record<string, unknown>).__APP_COMMIT__ = "";
  });

  it("hides version section when both globals are empty", () => {
    (globalThis as Record<string, unknown>).__APP_VERSION__ = "";
    (globalThis as Record<string, unknown>).__APP_COMMIT__ = "";
    render(<AppFooter />);
    const version = document.querySelector(".app-footer__version");
    expect(version).toBeNull();
  });
});

describe("AppFooter menu keyboard", () => {
  it("is a disclosure, not an ARIA menu", () => {
    render(<AppFooter />);
    expect(screen.getByLabelText("safety.footer.menu")).not.toHaveAttribute("aria-haspopup");
  });

  it("moves focus into the menu on open and back to the toggle on Escape", () => {
    const { container } = render(<AppFooter />);
    const toggle = screen.getByLabelText("safety.footer.menu");
    toggle.focus();
    fireEvent.click(toggle);
    const menu = container.querySelector(".app-footer__menu") as HTMLElement;
    expect(menu.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelector(".app-footer__menu")).toBeNull();
    expect(toggle).toHaveFocus();
  });
});

describe("AppFooter language toggle and brand tokens", () => {
  it("names the language it switches to and marks the abbreviation's language", () => {
    mockLanguage = "en";
    render(<AppFooter />);
    const button = screen.getByText("NL");
    expect(button).toHaveAttribute("lang", "nl");
    expect(button).toHaveAttribute("aria-label", "safety.footer.switchLanguage");
  });

  it("keeps GitHub and the licence code out of translation", () => {
    render(<AppFooter />);
    expect(screen.getByText("GitHub")).toHaveAttribute("translate", "no");
    expect(screen.getByText("AGPL-3.0")).toHaveAttribute("translate", "no");
  });
});
