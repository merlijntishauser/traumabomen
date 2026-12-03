import { act, render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InspectorSaveWhisper, useInspectorStatus } from "./InspectorStatus";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  vi.useRealTimers();
});

describe("useInspectorStatus", () => {
  it("starts idle", () => {
    const { result } = renderHook(() => useInspectorStatus());
    expect(result.current.status).toBe("idle");
  });

  it("saved fades back to idle after a moment", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useInspectorStatus());
    act(() => result.current.report("saved"));
    expect(result.current.status).toBe("saved");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.status).toBe("idle");
  });

  it("error persists until the next save", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useInspectorStatus());
    act(() => result.current.report("error"));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current.status).toBe("error");
    act(() => result.current.report("saved"));
    expect(result.current.status).toBe("saved");
  });
});

describe("InspectorSaveWhisper", () => {
  it("keeps the live region mounted but empty when idle", () => {
    const { container } = render(<InspectorSaveWhisper status="idle" />);
    const live = container.querySelector("[aria-live='polite']");
    expect(live).toBeEmptyDOMElement();
    // The visible whisper keeps its text so it can fade out, hidden from screen readers.
    const whisper = container.querySelector(".inspector-whisper");
    expect(whisper).not.toHaveClass("inspector-whisper--visible");
    expect(whisper).toHaveAttribute("aria-hidden", "true");
  });

  it("puts the text into the same live region when a save lands", () => {
    const { container, rerender } = render(<InspectorSaveWhisper status="idle" />);
    const live = container.querySelector("[aria-live='polite']");
    rerender(<InspectorSaveWhisper status="saved" />);
    expect(container.querySelector("[aria-live='polite']")).toBe(live);
    expect(live).toHaveTextContent("inspector.saved");
  });

  it("shows saved when saved and keeps the text through the fade back to idle", () => {
    const { container, rerender } = render(<InspectorSaveWhisper status="saved" />);
    const whisper = container.querySelector(".inspector-whisper");
    expect(whisper).toHaveClass("inspector-whisper--visible");
    expect(whisper).toHaveTextContent("inspector.saved");
    rerender(<InspectorSaveWhisper status="idle" />);
    expect(whisper).not.toHaveClass("inspector-whisper--visible");
    expect(whisper).toHaveTextContent("inspector.saved");
  });

  it("shows and announces a persistent error message on error", () => {
    const { container } = render(<InspectorSaveWhisper status="error" />);
    const whisper = container.querySelector(".inspector-whisper");
    expect(whisper).toHaveClass("inspector-whisper--visible");
    expect(whisper).toHaveClass("inspector-whisper--error");
    expect(whisper).toHaveTextContent("inspector.saveFailed");
    expect(container.querySelector("[aria-live='polite']")).toHaveTextContent(
      "inspector.saveFailed",
    );
  });
});
