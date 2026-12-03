import { Settings, Shield, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useFeatureFlags } from "../../hooks/useFeatureFlags";
import { AutoLockSection } from "./settings/AutoLockSection";
import { ChangePassphraseSection } from "./settings/ChangePassphraseSection";
import { ChangePasswordSection } from "./settings/ChangePasswordSection";
import { DeleteAccountSection } from "./settings/DeleteAccountSection";
import { DisplayNameSection } from "./settings/DisplayNameSection";
import { PassphraseHintSection } from "./settings/PassphraseHintSection";
import "./SettingsPanel.css";

export interface ViewTab {
  label: string;
  content: ReactNode;
}

interface Props {
  viewTab: ViewTab;
  className?: string;
}

type TabId = "view" | "security" | "delete";

interface SidebarTab {
  id: TabId;
  label: string;
  icon: ReactNode;
  danger?: boolean;
}

const T_TITLE = "settings.title";

/** The display name only matters once sharing is on, so it follows the same flag. */
function SharingDisplayName() {
  const { data: flags } = useFeatureFlags();
  if (flags?.tree_sharing !== true) return null;
  return (
    <>
      <DisplayNameSection />
      <div className="settings-panel__divider" />
    </>
  );
}

export function SettingsPanel({ viewTab, className }: Props) {
  const { t } = useTranslation();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabId>("view");
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Open as a modal dialog when shown; Escape closes it via the cancel event,
  // and a click on the backdrop (the dialog element itself) closes it too.
  useEffect(() => {
    if (!open) return;
    // The dialog is mounted fresh whenever `open` turns true, so the ref is set
    // and the dialog is not open yet.
    const dialog = dialogRef.current as HTMLDialogElement;
    dialog.showModal();
    function handleBackdropClick(e: MouseEvent) {
      if (e.target === dialog) setOpen(false);
    }
    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, [open]);

  function handleOpen() {
    setTab("view");
    setOpen(true);
  }

  const tabs: SidebarTab[] = [
    { id: "view", label: viewTab.label, icon: <Settings size={16} /> },
    { id: "security", label: t("settings.security"), icon: <Shield size={16} /> },
    { id: "delete", label: t("settings.deleteAccount"), icon: <Trash2 size={16} />, danger: true },
  ];

  return (
    <>
      <button
        type="button"
        className={`settings-panel__trigger ${className ?? ""}`}
        onClick={handleOpen}
        aria-label={t(T_TITLE)}
      >
        <Settings size={14} />
      </button>

      {open &&
        createPortal(
          <dialog
            ref={dialogRef}
            className="settings-modal"
            aria-label={t(T_TITLE)}
            onCancel={(e) => {
              e.preventDefault();
              setOpen(false);
            }}
          >
            <div className="settings-modal__sidebar">
              <h2 className="settings-modal__title">{t(T_TITLE)}</h2>
              <nav className="settings-modal__nav">
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`settings-modal__nav-item${tab === item.id ? " settings-modal__nav-item--active" : ""}${item.danger ? " settings-modal__nav-item--danger" : ""}`}
                    aria-current={tab === item.id ? "page" : undefined}
                    onClick={() => setTab(item.id)}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>

            <div className="settings-modal__content">
              <button
                type="button"
                className="settings-modal__close"
                onClick={() => setOpen(false)}
                aria-label={t("common.close")}
              >
                <X size={18} />
              </button>

              {tab === "view" && viewTab.content}

              {tab === "security" && (
                <>
                  <ChangePasswordSection />
                  <div className="settings-panel__divider" />
                  <ChangePassphraseSection />
                  <div className="settings-panel__divider" />
                  <PassphraseHintSection />
                  <div className="settings-panel__divider" />
                  <SharingDisplayName />
                  <AutoLockSection />
                </>
              )}

              {tab === "delete" && <DeleteAccountSection />}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
