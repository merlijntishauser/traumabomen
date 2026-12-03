import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as buildDemoStateModule from "../lib/buildDemoState";
import { useDemoTreeData } from "./useDemoTreeData";

describe("useDemoTreeData", () => {
  it("loads the English fixture into a populated demo state", async () => {
    const { result } = renderHook(() => useDemoTreeData("en"));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.treeName).toBeTruthy();
    expect(result.current?.persons.size).toBeGreaterThan(0);
    expect(result.current?.relationships.size).toBeGreaterThan(0);
  });

  it("drops a fixture that finishes loading after the hook is gone", async () => {
    const build = vi.spyOn(buildDemoStateModule, "buildDemoState");
    try {
      const { result, unmount } = renderHook(() => useDemoTreeData("en"));
      unmount();
      // Let the dynamic import settle; the late result must not be used.
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(result.current).toBeNull();
      expect(build).not.toHaveBeenCalled();
    } finally {
      build.mockRestore();
    }
  });

  it("loads the Dutch fixture for an nl language tag", async () => {
    const { result } = renderHook(() => useDemoTreeData("nl-NL"));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.persons.size).toBeGreaterThan(0);
  });
});
