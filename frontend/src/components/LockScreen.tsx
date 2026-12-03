import { Lock } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./LockScreen.css";
import { PassphraseInput } from "./PassphraseInput";

interface Props {
  wrongAttempts: number;
  onUnlock: (passphrase: string) => void;
  onLogout: () => void;
}

export function LockScreen({ wrongAttempts, onUnlock, onLogout }: Props) {
  const { t } = useTranslation();
  const [passphrase, setPassphrase] = useState("");
  const [shaking, setShaking] = useState(false);
  const [shakeNonce, setShakeNonce] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevAttemptsRef = useRef(wrongAttempts);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const promptId = useId();

  // Open as a modal dialog and auto-focus the input on mount
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    inputRef.current?.focus();
  }, []);

  // Shake animation on wrong attempt (previous prop pattern)
  if (wrongAttempts > prevAttemptsRef.current) {
    prevAttemptsRef.current = wrongAttempts;
    setShaking(true);
    setPassphrase("");
    setShakeNonce((n) => n + 1);
  }

  // Clear the shake flag 400ms after each wrong attempt. The timer id is local,
  // so the cleanup never reads a stale ref; it is cleared on unmount or re-shake.
  useEffect(() => {
    if (shakeNonce === 0) return;
    const id = setTimeout(() => setShaking(false), 400);
    return () => clearTimeout(id);
  }, [shakeNonce]);

  // Keep keyboard shortcuts from reaching the app behind the lock screen.
  // The passphrase input is left alone, and Escape propagates for double-Esc
  // detection. Keys on the lock screen's own buttons keep their default
  // action, so Tab, Enter and Space still move focus and press them.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as Node;
      if (target === inputRef.current) return;
      if (e.key === "Escape") return;
      e.stopPropagation();
      if (!dialogRef.current?.contains(target)) e.preventDefault();
    }

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!passphrase) return;
    onUnlock(passphrase);
  }

  return (
    <dialog
      ref={dialogRef}
      className="lock-screen"
      aria-label={t("safety.lock.title")}
      onCancel={(e) => e.preventDefault()}
    >
      <div className="lock-screen__card">
        <picture>
          <source srcSet="/images/hero-unlock-dark.webp" type="image/webp" />
          <img
            className="lock-screen__bg lock-screen__bg--dark"
            src="/images/hero-unlock-dark.jpg"
            alt=""
            aria-hidden="true"
          />
        </picture>
        <picture>
          <source srcSet="/images/hero-unlock-light.webp" type="image/webp" />
          <img
            className="lock-screen__bg lock-screen__bg--light"
            src="/images/hero-unlock-light.jpg"
            alt=""
            aria-hidden="true"
          />
        </picture>
        <div className="lock-screen__content">
          <div className="lock-screen__icon">
            <Lock size={24} aria-hidden="true" />
          </div>
          <h2 className="lock-screen__title">{t("safety.lock.title")}</h2>
          <p id={promptId} className="lock-screen__subtitle">
            {t("safety.lock.passphrase")}
          </p>

          <form className="lock-screen__form" onSubmit={handleSubmit}>
            <div className="lock-screen__input-wrapper">
              <PassphraseInput
                ref={inputRef}
                aria-labelledby={promptId}
                className={`lock-screen__input${shaking ? " lock-screen__input--shake" : ""}`}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="lock-screen__error" role="alert">
              {wrongAttempts > 0 && t("safety.lock.wrongPassphrase")}
            </div>
            <button type="submit" className="lock-screen__submit" disabled={!passphrase}>
              {t("safety.lock.unlock")}
            </button>
          </form>
          <button type="button" className="lock-screen__logout" onClick={onLogout}>
            {t("auth.switchAccount")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
