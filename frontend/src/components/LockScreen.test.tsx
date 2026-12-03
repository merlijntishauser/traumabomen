import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { LockScreen } from "./LockScreen";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string) => k,
    i18n: { language: "en" },
  }),
}));

describe("LockScreen", () => {
  it("opens the modal once when effects run twice", () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    try {
      render(
        <StrictMode>
          <LockScreen wrongAttempts={0} onUnlock={vi.fn()} onLogout={vi.fn()} />
        </StrictMode>,
      );
      expect(showModal).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("dialog")).toHaveAttribute("open");
    } finally {
      showModal.mockRestore();
    }
  });

  it("renders lock screen with title and input", () => {
    const onUnlock = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />);

    expect(screen.getByText("safety.lock.title")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    // Native <dialog> conveys modality itself (opened via showModal).
    expect(dialog.tagName).toBe("DIALOG");

    // Password input is present
    const input = document.querySelector("input[type='password']");
    expect(input).toBeTruthy();
  });

  it("calls onUnlock with passphrase on submit", async () => {
    const user = userEvent.setup();
    const onUnlock = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />);

    const input = document.querySelector("input[type='password']") as HTMLInputElement;
    await user.type(input, "my-secret-passphrase");
    await user.click(screen.getByRole("button", { name: "safety.lock.unlock" }));

    expect(onUnlock).toHaveBeenCalledTimes(1);
    expect(onUnlock).toHaveBeenCalledWith("my-secret-passphrase");
  });

  it("shows error message when wrongAttempts > 0", () => {
    const onUnlock = vi.fn();
    const { rerender } = render(
      <LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />,
    );

    // No error initially
    expect(screen.queryByText("safety.lock.wrongPassphrase")).not.toBeInTheDocument();

    // Re-render with wrong attempts
    rerender(<LockScreen wrongAttempts={1} onUnlock={onUnlock} onLogout={vi.fn()} />);

    expect(screen.getByText("safety.lock.wrongPassphrase")).toBeInTheDocument();
  });

  it("does not call onUnlock when submitting empty passphrase", async () => {
    const user = userEvent.setup();
    const onUnlock = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />);

    // Submit button should be disabled with empty input
    const submitBtn = screen.getByRole("button", { name: "safety.lock.unlock" });
    expect(submitBtn).toBeDisabled();

    await user.click(submitBtn);
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it("handleSubmit guards against empty passphrase via form submit", () => {
    const onUnlock = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />);

    const form = document.querySelector(".lock-screen__form") as HTMLFormElement;
    fireEvent.submit(form);
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it("blocks non-Escape keyboard events outside the input", () => {
    const onUnlock = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />);

    // Dispatch a keydown on document (not on the input)
    const event = new KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    });
    const prevented = !document.dispatchEvent(event);
    // The event should have been stopped (preventDefault called in capturing phase)
    expect(prevented).toBe(true);
  });

  it("names the passphrase field with the unlock prompt", () => {
    render(<LockScreen wrongAttempts={0} onUnlock={vi.fn()} onLogout={vi.fn()} />);
    const input = document.querySelector("input[type='password']") as HTMLInputElement;
    expect(input).toHaveAccessibleName("safety.lock.passphrase");
  });

  it("lets keys on its own buttons keep their default action but stops them reaching the app", () => {
    const appShortcut = vi.fn();
    document.addEventListener("keydown", appShortcut);
    try {
      render(<LockScreen wrongAttempts={0} onUnlock={vi.fn()} onLogout={vi.fn()} />);
      const switchAccount = screen.getByRole("button", { name: "auth.switchAccount" });
      for (const key of ["Tab", "Enter", " "]) {
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        switchAccount.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
      expect(appShortcut).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", appShortcut);
    }
  });

  it("can tab from the passphrase field to the switch-account button and press it", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={vi.fn()} onLogout={onLogout} />);
    await user.type(document.querySelector("input[type='password']") as HTMLInputElement, "x");
    // Field, show toggle, Unlock, Switch account.
    await user.tab();
    expect(screen.getByRole("button", { name: "common.showPassphrase" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "safety.lock.unlock" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "auth.switchAccount" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("allows Escape key to propagate through", () => {
    const onUnlock = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />);

    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    const notPrevented = document.dispatchEvent(event);
    // Escape should NOT be prevented (for double-Esc detection)
    expect(notPrevented).toBe(true);
  });

  it("renders two theme-aware background images", () => {
    const onUnlock = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />);

    const images = document.querySelectorAll(".lock-screen__bg");
    expect(images).toHaveLength(2);
    expect(images[0].getAttribute("src")).toBe("/images/hero-unlock-dark.jpg");
    expect(images[1].getAttribute("src")).toBe("/images/hero-unlock-light.jpg");
    for (const img of images) {
      expect(img.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("wraps each image in a picture element with webp source", () => {
    render(<LockScreen wrongAttempts={0} onUnlock={vi.fn()} onLogout={vi.fn()} />);

    const card = document.querySelector(".lock-screen__card")!;
    const pictures = card.querySelectorAll("picture");
    expect(pictures).toHaveLength(2);
    const sources = card.querySelectorAll("source[type='image/webp']");
    expect(sources).toHaveLength(2);
    expect(sources[0].getAttribute("srcset")).toBe("/images/hero-unlock-dark.webp");
    expect(sources[1].getAttribute("srcset")).toBe("/images/hero-unlock-light.webp");
  });

  it("calls onLogout when logout button is clicked", async () => {
    const user = userEvent.setup();
    const onUnlock = vi.fn();
    const onLogout = vi.fn();
    render(<LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={onLogout} />);

    await user.click(screen.getByText("auth.switchAccount"));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("cannot be dismissed with the cancel event", () => {
    render(<LockScreen wrongAttempts={0} onUnlock={vi.fn()} onLogout={vi.fn()} />);
    const event = new Event("cancel", { cancelable: true });
    screen.getByRole("dialog").dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("removes the shake class 400ms after a wrong attempt", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <LockScreen wrongAttempts={0} onUnlock={vi.fn()} onLogout={vi.fn()} />,
      );
      rerender(<LockScreen wrongAttempts={1} onUnlock={vi.fn()} onLogout={vi.fn()} />);
      const input = document.querySelector("input[type='password']") as HTMLInputElement;
      expect(input.className).toContain("shake");
      act(() => {
        vi.advanceTimersByTime(399);
      });
      expect(input.className).toContain("shake");
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(input.className).not.toContain("shake");
    } finally {
      vi.useRealTimers();
    }
  });

  it("applies shake class when wrongAttempts increases", () => {
    const onUnlock = vi.fn();
    const { rerender } = render(
      <LockScreen wrongAttempts={0} onUnlock={onUnlock} onLogout={vi.fn()} />,
    );

    const input = document.querySelector("input[type='password']") as HTMLInputElement;
    expect(input.className).not.toContain("shake");

    rerender(<LockScreen wrongAttempts={1} onUnlock={onUnlock} onLogout={vi.fn()} />);
    expect(input.className).toContain("shake");
  });
});
