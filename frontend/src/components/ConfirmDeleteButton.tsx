import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./ConfirmDeleteButton.css";

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  label: string;
  confirmLabel: string;
  className?: string;
}

export function ConfirmDeleteButton({
  onConfirm,
  label,
  confirmLabel,
  className = "btn btn--danger",
}: ConfirmDeleteButtonProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const wasConfirming = useRef(false);

  // Keep the keyboard user's place: into the strip when it opens (on the safe
  // choice), back to the trigger when it closes without a confirm. Focus is
  // only restored when it was lost (on the body), never stolen from elsewhere.
  useEffect(() => {
    if (confirming) {
      cancelRef.current?.focus();
    } else if (wasConfirming.current && document.activeElement === document.body) {
      triggerRef.current?.focus();
    }
    wasConfirming.current = confirming;
  }, [confirming]);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 10000);
    return () => clearTimeout(timer);
  }, [confirming]);

  if (!confirming) {
    return (
      <button
        type="button"
        ref={triggerRef}
        className={className}
        onClick={() => setConfirming(true)}
      >
        {label}
      </button>
    );
  }

  return (
    <span className="confirm-delete">
      <span className="confirm-delete__label" role="alert">
        {confirmLabel}
      </span>
      <span className="confirm-delete__actions">
        <button
          type="button"
          className="confirm-delete__btn confirm-delete__btn--confirm"
          onClick={onConfirm}
        >
          {label}
        </button>
        <button
          type="button"
          ref={cancelRef}
          className="confirm-delete__btn confirm-delete__btn--cancel"
          onClick={() => setConfirming(false)}
        >
          {t("common.cancel")}
        </button>
      </span>
    </span>
  );
}
