import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "./useAvailableThemes";
import { useTheme } from "./useTheme";

// Provide a simple in-memory localStorage mock for the test environment
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (index: number) => Object.keys(store)[index] ?? null,
  };
})();
vi.stubGlobal("localStorage", localStorageMock);

const STORAGE_KEY = "traumabomen-theme";

describe("useTheme", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("defaults to dark when no stored theme exists", () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe("dark");
  });

  it("falls back to dark when storage throws", () => {
    const spy = vi.spyOn(localStorageMock, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe("dark");
    spy.mockRestore();
  });

  it("falls back to dark when localStorage does not exist", () => {
    vi.stubGlobal("localStorage", undefined);
    try {
      const { result } = renderHook(() => useTheme());
      expect(result.current.theme).toBe("dark");
    } finally {
      vi.stubGlobal("localStorage", localStorageMock);
    }
  });

  it("reads stored theme from localStorage", () => {
    localStorage.setItem(STORAGE_KEY, "light");
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe("light");
  });

  it("ignores invalid stored theme and defaults to dark", () => {
    localStorage.setItem(STORAGE_KEY, "neon");
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe("dark");
  });

  it("toggle switches dark to light", () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe("dark");

    act(() => {
      result.current.toggle();
    });

    expect(result.current.theme).toBe("light");
  });

  it("toggle switches light to dark", () => {
    localStorage.setItem(STORAGE_KEY, "light");
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe("light");

    act(() => {
      result.current.toggle();
    });

    expect(result.current.theme).toBe("dark");
  });

  it("sets data-theme attribute on document.documentElement", () => {
    const { result } = renderHook(() => useTheme());

    // After initial render with dark theme
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

    act(() => {
      result.current.toggle();
    });

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("persists theme to localStorage on change", () => {
    const { result } = renderHook(() => useTheme());

    act(() => {
      result.current.toggle();
    });

    expect(localStorage.getItem(STORAGE_KEY)).toBe("light");
  });

  it("falls back to dark when stored theme is not in available list", () => {
    localStorage.setItem(STORAGE_KEY, "unknown");
    const themes: Theme[] = ["dark", "light"];
    const { result } = renderHook(() => useTheme(themes));
    expect(result.current.theme).toBe("dark");
  });

  it("setTheme sets a specific theme directly", () => {
    const themes: Theme[] = ["dark", "light"];
    const { result } = renderHook(() => useTheme(themes));
    expect(result.current.theme).toBe("dark");

    act(() => {
      result.current.setTheme("light");
    });
    expect(result.current.theme).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("light");
  });

  it("setTheme ignores themes not in available list", () => {
    const themes: Theme[] = ["dark", "light"];
    const { result } = renderHook(() => useTheme(themes));
    expect(result.current.theme).toBe("dark");

    act(() => {
      // @ts-expect-error -- testing invalid theme value
      result.current.setTheme("unknown");
    });
    expect(result.current.theme).toBe("dark");
  });

  it("returns availableThemes in the result", () => {
    const themes: Theme[] = ["dark", "light"];
    const { result } = renderHook(() => useTheme(themes));
    expect(result.current.availableThemes).toEqual(themes);
  });
});

function Probe() {
  return createElement("span", null, useTheme().theme);
}

describe("useTheme on the server", () => {
  it("renders the default dark theme without reading storage", () => {
    localStorage.setItem(STORAGE_KEY, "light");
    expect(renderToString(createElement(Probe))).toContain(">dark<");
  });
});
