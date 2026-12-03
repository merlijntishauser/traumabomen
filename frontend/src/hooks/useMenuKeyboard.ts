import { type KeyboardEvent, type RefObject, useEffect } from "react";

/** The enabled buttons of a menu, in document order. */
function menuItems(menu: HTMLElement): HTMLButtonElement[] {
  return Array.from(menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
}

/** Index of the item to focus after `key`, or null when the key is not a menu key. */
export function nextMenuIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return current < 0 ? 0 : (current + 1) % count;
    case "ArrowUp":
      return current < 0 ? count - 1 : (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/**
 * Keyboard model for a role="menu" that is mounted while open: focus moves to
 * the first item on open, ArrowUp/ArrowDown/Home/End move between items, and
 * focus returns to whatever had it before when the menu closes.
 * Returns the onKeyDown handler for the menu element.
 */
export function useMenuKeyboard(menuRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const previous = document.activeElement as HTMLElement | null;
    menuItems(menu)[0]?.focus();
    return () => {
      const active = document.activeElement;
      const focusWasInMenu = !active || active === document.body || menu.contains(active);
      if (focusWasInMenu && previous?.isConnected) previous.focus();
    };
  }, [menuRef]);

  return (e: KeyboardEvent<HTMLElement>) => {
    const items = menuItems(e.currentTarget);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = nextMenuIndex(e.key, current, items.length);
    if (next === null) return;
    e.preventDefault();
    items[next].focus();
  };
}
