import { fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { RemoveSharedTreeDialog } from "./RemoveSharedTreeDialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function renderDialog(overrides: { busy?: boolean; error?: string | null } = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <RemoveSharedTreeDialog
      ownerLabel="Anna"
      busy={overrides.busy ?? false}
      error={overrides.error ?? null}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel };
}

function pressEscape() {
  const dialog = screen.getByRole("dialog");
  const event = new Event("cancel", { cancelable: true });
  fireEvent(dialog, event);
  return event;
}

describe("RemoveSharedTreeDialog", () => {
  it("opens as a modal dialog labelled by the confirmation title", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAccessibleName("share.removeFromListTitle");
  });

  it("opens the modal only once when effects run twice", () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    try {
      render(
        <StrictMode>
          <RemoveSharedTreeDialog
            ownerLabel="Anna"
            busy={false}
            error={null}
            onConfirm={vi.fn()}
            onCancel={vi.fn()}
          />
        </StrictMode>,
      );
      expect(showModal).toHaveBeenCalledTimes(1);
    } finally {
      showModal.mockRestore();
    }
  });

  it("cancels on Escape without letting the browser close the dialog itself", () => {
    const { onCancel } = renderDialog();
    const event = pressEscape();
    expect(event.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape while the removal is in flight", () => {
    const { onCancel } = renderDialog({ busy: true });
    const event = pressEscape();
    expect(event.defaultPrevented).toBe(true);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe("RemoveSharedTreeDialog busy label", () => {
  it("shows an in-progress label on the confirm button", () => {
    renderDialog({ busy: true });
    expect(screen.getByRole("button", { name: "share.removingFromList" })).toBeDisabled();
  });
});
