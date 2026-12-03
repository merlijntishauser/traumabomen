import { Check, ChevronDown, ChevronUp, Plus, Settings2, Waypoints } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMenuKeyboard } from "../../hooks/useMenuKeyboard";
import type { DecryptedPattern } from "../../hooks/useTreeData";
import { getPatternColor } from "../../lib/patternColors";
import "./PatternFocusMenu.css";

interface PatternFocusMenuProps {
  patterns: Map<string, DecryptedPattern>;
  focusedPatternId: string | null;
  onFocus: (id: string | null) => void;
  // Omitted on read-only surfaces (the public demo) where patterns cannot be managed.
  onManage?: () => void;
  // Opens the pattern manager on the new-pattern form; omitted where onManage is.
  onCreate?: () => void;
  // When set, the trigger is a labeled indigo dropdown button instead of a bare
  // toolbar icon (used in the public demo header, beside the CTA).
  label?: string;
  // Class for the bare icon trigger; its `--active` modifier marks a focus.
  triggerClassName?: string;
  iconSize?: number;
  // "side" opens the dropdown beside the trigger (the workspace rail).
  placement?: "below" | "side";
}

/** The open dropdown: mounted only while open, so it owns focus entry, arrows and focus return. */
function FocusDropdown({ children }: { children: ReactNode }) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const onKeyDown = useMenuKeyboard(menuRef);
  return (
    <div
      className="pattern-focus-menu__dropdown"
      role="menu"
      tabIndex={-1}
      ref={menuRef}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  );
}

/**
 * Toolbar dropdown for the canvas pattern spotlight: pick one saved pattern to
 * focus (single-select), clear the focus, or open the pattern manager.
 */
export function PatternFocusMenu({
  patterns,
  focusedPatternId,
  onFocus,
  onManage,
  onCreate,
  label,
  triggerClassName = "tree-toolbar__icon-btn",
  iconSize = 14,
  placement = "below",
}: PatternFocusMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const list = Array.from(patterns.values());
  const active = focusedPatternId !== null;

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    // Capture phase, so the workspace's Escape (close everything) sees it handled.
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div
      className={`pattern-focus-menu${placement === "side" ? " pattern-focus-menu--side" : ""}`}
      data-open={open}
      ref={ref}
    >
      {label ? (
        <button
          type="button"
          className="btn btn--primary pattern-focus-menu__trigger"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={t("pattern.focus.menu")}
        >
          <Waypoints size={14} />
          <span>{label}</span>
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      ) : (
        <button
          type="button"
          className={`${triggerClassName}${active ? ` ${triggerClassName}--active` : ""}`}
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={t("pattern.focus.menu")}
        >
          <Waypoints size={iconSize} />
        </button>
      )}

      {open && (
        <FocusDropdown>
          {list.length === 0 ? (
            <div className="pattern-focus-menu__empty">{t("pattern.empty")}</div>
          ) : (
            <>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={!active}
                className="pattern-focus-menu__item"
                onClick={() => {
                  onFocus(null);
                  setOpen(false);
                }}
              >
                <span className="pattern-focus-menu__check">{!active && <Check size={13} />}</span>
                <span className="pattern-focus-menu__name">{t("pattern.focus.showAll")}</span>
              </button>
              {list.map((p) => {
                const isFocused = p.id === focusedPatternId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isFocused}
                    className="pattern-focus-menu__item"
                    onClick={() => {
                      onFocus(isFocused ? null : p.id);
                      setOpen(false);
                    }}
                  >
                    <span className="pattern-focus-menu__check">
                      {isFocused && <Check size={13} />}
                    </span>
                    <span
                      className="pattern-focus-menu__dot"
                      style={{ backgroundColor: getPatternColor(p.color) }}
                    />
                    <span className="pattern-focus-menu__name">{p.name}</span>
                  </button>
                );
              })}
            </>
          )}
          {onCreate && (
            <button
              type="button"
              role="menuitem"
              className="pattern-focus-menu__manage"
              onClick={() => {
                onCreate();
                setOpen(false);
              }}
            >
              <Plus size={13} />
              {t("pattern.newPattern")}
            </button>
          )}
          {onManage && (
            <button
              type="button"
              role="menuitem"
              className="pattern-focus-menu__manage"
              onClick={() => {
                onManage();
                setOpen(false);
              }}
            >
              <Settings2 size={13} />
              {t("pattern.focus.manage")}
            </button>
          )}
        </FocusDropdown>
      )}
    </div>
  );
}
