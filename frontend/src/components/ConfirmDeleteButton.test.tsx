import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

describe("ConfirmDeleteButton", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows label initially", () => {
    render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("shows confirmation strip after first click", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);

    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(screen.getByText("Sure?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "common.cancel" })).toBeInTheDocument();
  });

  it("calls onConfirm when confirm button is clicked", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onConfirm = vi.fn();
    render(<ConfirmDeleteButton onConfirm={onConfirm} label="Delete" confirmLabel="Sure?" />);

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("cancels confirmation when cancel button is clicked", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Sure?")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "common.cancel" }));
    expect(screen.queryByText("Sure?")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("auto-cancels after 10 seconds", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Sure?")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10000);
    });

    expect(screen.queryByText("Sure?")).not.toBeInTheDocument();
  });

  it("uses default className when not provided", () => {
    render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);
    expect(screen.getByRole("button")).toHaveClass("btn--danger");
  });

  it("uses custom className when provided", () => {
    render(
      <ConfirmDeleteButton
        onConfirm={vi.fn()}
        label="Delete"
        confirmLabel="Sure?"
        className="custom-class"
      />,
    );
    expect(screen.getByRole("button")).toHaveClass("custom-class");
  });
});

describe("ConfirmDeleteButton focus", () => {
  it("moves focus to cancel when the strip opens and back to the trigger on cancel", () => {
    render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);
    const trigger = screen.getByRole("button", { name: "Delete" });
    trigger.focus();
    fireEvent.click(trigger);
    const cancel = screen.getByRole("button", { name: "common.cancel" });
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
  });

  it("returns focus to the trigger when the strip times out", () => {
    vi.useFakeTimers();
    try {
      render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      act(() => {
        vi.advanceTimersByTime(10000);
      });
      expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ConfirmDeleteButton announcement", () => {
  it("announces the confirmation prompt when it opens", () => {
    render(<ConfirmDeleteButton onConfirm={vi.fn()} label="Delete" confirmLabel="Sure?" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Sure?");
  });
});
