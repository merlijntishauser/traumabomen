import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { StripeEntry } from "../../lib/familyStripes";
import { StripesKey } from "./StripesKey";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function entry(partial: Partial<StripeEntry> & { id: string }): StripeEntry {
  return {
    kind: "trauma_event",
    category: "loss",
    title: partial.id,
    personIds: ["a"],
    spans: [{ from: 2000, to: 2000 }],
    approx: false,
    ...partial,
  };
}

function renderKey(entries: StripeEntry[]) {
  const props = {
    entries,
    litKeys: null,
    pinnedKey: null,
    onHoverKey: vi.fn(),
    onTogglePin: vi.fn(),
  };
  const view = render(<StripesKey {...props} />);
  return { ...view, props };
}

describe("StripesKey", () => {
  it("renders nothing when there are no entries to describe", () => {
    const { container } = renderKey([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists a diagnosed classification, and no suspected or approximate items", () => {
    renderKey([entry({ id: "dx", kind: "classification", category: "diagnosed" })]);
    expect(screen.getByRole("button", { name: "classification.status.diagnosed" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "classification.status.suspected" })).toBeNull();
    expect(screen.queryByRole("button", { name: "timeline.key.approx" })).toBeNull();
  });

  it("lists a suspected classification and an approximate date key, but not diagnosed", () => {
    renderKey([
      entry({ id: "sx", kind: "classification", category: "suspected" }),
      entry({ id: "t", approx: true }),
    ]);
    expect(screen.getByRole("button", { name: "classification.status.suspected" })).toBeVisible();
    expect(screen.getByRole("button", { name: "timeline.key.approx" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "classification.status.diagnosed" })).toBeNull();
  });

  it("lists life events by category and reports hovering and pinning an item", () => {
    const { props } = renderKey([entry({ id: "l", kind: "life_event", category: "education" })]);
    const item = screen.getByRole("button", { name: "lifeEvent.category.education" });
    fireEvent.pointerEnter(item);
    expect(props.onHoverKey).toHaveBeenCalledWith("life_event:education");
    fireEvent.click(item);
    expect(props.onTogglePin).toHaveBeenCalledWith("life_event:education");
  });

  it("reports leaving, focusing and blurring a key item", () => {
    const { props } = renderKey([entry({ id: "l", kind: "life_event", category: "education" })]);
    const item = screen.getByRole("button", { name: "lifeEvent.category.education" });
    fireEvent.focus(item);
    expect(props.onHoverKey).toHaveBeenLastCalledWith("life_event:education");
    fireEvent.blur(item);
    expect(props.onHoverKey).toHaveBeenLastCalledWith(null);
    fireEvent.focus(item);
    fireEvent.pointerLeave(item);
    expect(props.onHoverKey).toHaveBeenLastCalledWith(null);
    expect(props.onHoverKey).toHaveBeenCalledTimes(4);
  });
});
