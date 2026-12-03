import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "./ThemeToggle";

const mockToggle = vi.fn();
const mockSetTheme = vi.fn();
let currentTheme = "dark";

beforeEach(() => {
  currentTheme = "dark";
  mockToggle.mockClear();
  mockSetTheme.mockClear();
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string) => k,
  }),
}));

vi.mock("../hooks/useAvailableThemes", () => ({
  useAvailableThemes: () => ["dark", "light"],
}));

vi.mock("../hooks/useTheme", () => ({
  useTheme: () => ({
    theme: currentTheme,
    toggle: mockToggle,
    setTheme: mockSetTheme,
    availableThemes: ["dark", "light"],
  }),
}));

describe("ThemeToggle", () => {
  it("renders a button", () => {
    render(<ThemeToggle />);
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("has the correct aria-label", () => {
    render(<ThemeToggle />);
    expect(screen.getByLabelText("theme.toggle")).toBeInTheDocument();
  });

  it("applies the provided className", () => {
    render(<ThemeToggle className="custom-class" />);
    expect(screen.getByRole("button")).toHaveClass("custom-class");
  });

  it("calls toggle when clicked", () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button"));
    expect(mockToggle).toHaveBeenCalledOnce();
  });

  it("renders a text row instead of the icon when given a label", () => {
    const { container } = render(<ThemeToggle label="Switch theme" />);
    expect(screen.getByRole("button")).toHaveTextContent("Switch theme");
    expect(container.querySelector("svg")).toBeNull();
  });

  it("calls onToggle after toggling", () => {
    const onToggle = vi.fn();
    render(<ThemeToggle label="Switch theme" onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button"));
    expect(mockToggle).toHaveBeenCalledOnce();
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("renders an SVG icon", () => {
    const { container } = render(<ThemeToggle />);
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders different icons for dark and light themes", () => {
    const { container: darkContainer } = render(<ThemeToggle />);
    const darkSvg = darkContainer.querySelector("svg")!.innerHTML;

    currentTheme = "light";
    const { container: lightContainer } = render(<ThemeToggle />);
    const lightSvg = lightContainer.querySelector("svg")!.innerHTML;

    // Dark shows sun icon (circle + lines), light shows moon icon (path)
    expect(darkSvg).not.toBe(lightSvg);
  });
});
