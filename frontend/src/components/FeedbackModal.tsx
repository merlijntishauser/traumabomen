import { useCallback, useEffect, useReducer, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { submitFeedback } from "../lib/api";
import type { FeedbackCreate } from "../types/api";
import "../styles/feedback.css";

const MAX_MESSAGE_LENGTH = 2000;
const CATEGORIES = ["bug", "feature", "general"] as const;

interface Props {
  onClose: () => void;
}

interface FeedbackState {
  category: FeedbackCreate["category"];
  message: string;
  anonymous: boolean;
  submitting: boolean;
  success: boolean;
  error: string;
}

type FeedbackAction =
  | { type: "SET_CATEGORY"; category: FeedbackCreate["category"] }
  | { type: "SET_MESSAGE"; message: string }
  | { type: "SET_ANONYMOUS"; anonymous: boolean }
  | { type: "SET_SUBMITTING"; submitting: boolean }
  | { type: "SET_SUCCESS" }
  | { type: "SET_ERROR"; error: string };

const feedbackInitialState: FeedbackState = {
  category: "general",
  message: "",
  anonymous: false,
  submitting: false,
  success: false,
  error: "",
};

function feedbackReducer(state: FeedbackState, action: FeedbackAction): FeedbackState {
  switch (action.type) {
    case "SET_CATEGORY":
      return { ...state, category: action.category };
    case "SET_MESSAGE":
      return { ...state, message: action.message };
    case "SET_ANONYMOUS":
      return { ...state, anonymous: action.anonymous };
    case "SET_SUBMITTING":
      return { ...state, submitting: action.submitting };
    case "SET_SUCCESS":
      return { ...state, success: true };
    case "SET_ERROR":
      return { ...state, error: action.error };
  }
}

export function FeedbackModal({ onClose }: Props) {
  const { t } = useTranslation();
  const [state, dispatch] = useReducer(feedbackReducer, feedbackInitialState);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const successCloseRef = useRef<HTMLButtonElement>(null);

  const handleClose = useCallback(() => {
    if (!state.submitting) onClose();
  }, [state.submitting, onClose]);

  useEffect(() => {
    // The dialog is always rendered, so the ref is set once effects run.
    const dialog = dialogRef.current as HTMLDialogElement;
    if (!dialog.open) dialog.showModal();
    function handleBackdropClick(e: MouseEvent) {
      if (e.target === dialog) handleClose();
    }
    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, [handleClose]);

  useEffect(() => {
    if (!state.success) return;
    successCloseRef.current?.focus();
    const timer = setTimeout(onClose, 3000);
    return () => clearTimeout(timer);
  }, [state.success, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.message.trim() || state.submitting) return;

    dispatch({ type: "SET_SUBMITTING", submitting: true });
    dispatch({ type: "SET_ERROR", error: "" });
    try {
      await submitFeedback({
        category: state.category,
        message: state.message.trim(),
        anonymous: state.anonymous,
      });
      dispatch({ type: "SET_SUCCESS" });
    } catch {
      dispatch({ type: "SET_ERROR", error: t("common.error") });
    } finally {
      dispatch({ type: "SET_SUBMITTING", submitting: false });
    }
  };

  const canSubmit = state.message.trim().length > 0 && !state.submitting;

  return createPortal(
    <dialog
      className="feedback-overlay"
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      aria-label={t("feedback.title")}
    >
      <div className="feedback-card">
        <div aria-live="polite">
          {state.success && <div className="feedback-success">{t("feedback.success")}</div>}
        </div>
        {state.success ? (
          <div className="feedback-actions">
            <button
              type="button"
              ref={successCloseRef}
              className="feedback-actions__cancel"
              onClick={onClose}
            >
              {t("common.close")}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <h2 className="feedback-card__title">{t("feedback.title")}</h2>

            <fieldset className="feedback-categories">
              <legend className="feedback-categories__label">{t("feedback.category")}</legend>
              {CATEGORIES.map((cat) => (
                <label key={cat} className="feedback-radio">
                  <input
                    type="radio"
                    name="feedback-category"
                    value={cat}
                    checked={state.category === cat}
                    onChange={() => dispatch({ type: "SET_CATEGORY", category: cat })}
                  />
                  {t(`feedback.category${cat.charAt(0).toUpperCase()}${cat.slice(1)}`)}
                </label>
              ))}
            </fieldset>

            <div className="feedback-message">
              <label className="feedback-message__label" htmlFor="feedback-message">
                {t("feedback.message")}
              </label>
              <textarea
                id="feedback-message"
                className="feedback-message__textarea"
                value={state.message}
                onChange={(e) =>
                  dispatch({
                    type: "SET_MESSAGE",
                    message: e.target.value.slice(0, MAX_MESSAGE_LENGTH),
                  })
                }
                placeholder={t("feedback.messagePlaceholder")}
                maxLength={MAX_MESSAGE_LENGTH}
              />
              <div className="feedback-message__counter">
                {t("feedback.charCount", {
                  count: state.message.length,
                  max: MAX_MESSAGE_LENGTH,
                })}
              </div>
            </div>

            <div className="feedback-anonymous">
              <label className="feedback-anonymous__toggle">
                <input
                  type="checkbox"
                  checked={state.anonymous}
                  onChange={(e) => dispatch({ type: "SET_ANONYMOUS", anonymous: e.target.checked })}
                />
                {t("feedback.anonymous")}
              </label>
              <div className="feedback-anonymous__note">{t("feedback.anonymousNote")}</div>
            </div>

            {state.error && (
              <p className="feedback-error" role="alert">
                {state.error}
              </p>
            )}

            <div className="feedback-actions">
              <button
                type="button"
                className="feedback-actions__cancel"
                onClick={handleClose}
                disabled={state.submitting}
              >
                {t("common.cancel")}
              </button>
              <button type="submit" className="feedback-actions__submit" disabled={!canSubmit}>
                {state.submitting ? t("feedback.sending") : t("feedback.submit")}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
