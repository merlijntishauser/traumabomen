import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import { treeQueryKeys, useTreeData } from "./useTreeData";

const mockCaptureMessage = vi.fn();
vi.mock("@sentry/react", () => ({
  captureMessage: (...args: unknown[]) => mockCaptureMessage(...args),
}));

const mockDecrypt = vi.fn(async (blob: string, _treeId: string) => JSON.parse(blob));
const mockTreeKeys = new Map([
  ["tree1", {} as CryptoKey],
  ["shared-tree", {} as CryptoKey],
]);
const mockSharedTrees = new Map([
  ["shared-tree", { shareId: "share-1", treeId: "shared-tree", ownerLabel: "Anna" }],
]);
vi.mock("../contexts/useEncryption", () => ({
  useEncryption: () => ({
    decrypt: (...args: unknown[]) => mockDecrypt(...args),
    masterKey: {} as CryptoKey,
    treeKeys: mockTreeKeys,
    sharedTrees: mockSharedTrees,
  }),
}));

vi.mock("../lib/api", () => ({
  getTree: vi.fn().mockResolvedValue({
    id: "tree1",
    encrypted_data: JSON.stringify({ name: "Test Tree" }),
  }),
  getPersons: vi.fn().mockResolvedValue([
    {
      id: "p1",
      encrypted_data: JSON.stringify({
        name: "Alice",
        birth_year: 1980,
        death_year: null,
        gender: "female",
        is_adopted: false,
        notes: null,
      }),
    },
  ]),
  getRelationships: vi.fn().mockResolvedValue([
    {
      id: "r1",
      source_person_id: "p1",
      target_person_id: "p2",
      encrypted_data: JSON.stringify({ type: "partner", periods: [] }),
    },
  ]),
  getEvents: vi.fn().mockResolvedValue([
    {
      id: "e1",
      person_ids: ["p1"],
      encrypted_data: JSON.stringify({
        title: "Event",
        description: "",
        category: "loss",
        approximate_date: "1990",
        severity: 3,
        tags: [],
      }),
    },
  ]),
  getLifeEvents: vi.fn().mockResolvedValue([
    {
      id: "le1",
      person_ids: ["p1"],
      encrypted_data: JSON.stringify({
        title: "Graduated",
        description: "Finished university",
        category: "education",
        approximate_date: "2002",
        impact: 2,
        tags: [],
      }),
    },
  ]),
  getClassifications: vi.fn().mockResolvedValue([
    {
      id: "cls1",
      person_ids: ["p1"],
      encrypted_data: JSON.stringify({
        dsm_category: "depressive",
        dsm_subcategory: null,
        status: "diagnosed",
        diagnosis_year: 1995,
        periods: [{ start_year: 1995, end_year: null }],
        notes: null,
      }),
    },
  ]),
  getTurningPoints: vi.fn().mockResolvedValue([
    {
      id: "tp1",
      person_ids: ["p1"],
      encrypted_data: JSON.stringify({
        title: "Broke the cycle",
        description: "Sought therapy",
        category: "cycle_breaking",
        approximate_date: "2010",
        significance: 4,
        tags: [],
      }),
    },
  ]),
  getPatterns: vi.fn().mockResolvedValue([
    {
      id: "pat1",
      person_ids: ["p1"],
      encrypted_data: JSON.stringify({
        name: "Test Pattern",
        description: "",
        color: "#818cf8",
        linked_entities: [],
      }),
    },
  ]),
  getSiblingGroups: vi.fn().mockResolvedValue([
    {
      id: "sg1",
      person_ids: ["p1"],
      encrypted_data: JSON.stringify({
        members: [{ name: "Sibling", birth_year: 1985 }],
      }),
    },
  ]),
  getJournalEntries: vi.fn().mockResolvedValue([
    {
      id: "j1",
      encrypted_data: JSON.stringify({
        text: "My first reflection",
        linked_entities: [],
      }),
      created_at: "2025-01-01T00:00:00Z",
      updated_at: "2025-01-01T00:00:00Z",
    },
  ]),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) =>
    QueryClientProvider({ client: queryClient, children });
}

describe("useTreeData", () => {
  it("returns empty maps while loading", () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    expect(result.current.persons.size).toBe(0);
    expect(result.current.relationships.size).toBe(0);
    expect(result.current.events.size).toBe(0);
    expect(result.current.lifeEvents.size).toBe(0);
    expect(result.current.turningPoints.size).toBe(0);
    expect(result.current.classifications.size).toBe(0);
    expect(result.current.patterns.size).toBe(0);
    expect(result.current.siblingGroups.size).toBe(0);
    expect(result.current.journalEntries.size).toBe(0);
    expect(result.current.isLoading).toBe(true);
  });

  it("loads only the outline for the shape scope", async () => {
    vi.mocked(api.getEvents).mockClear();
    vi.mocked(api.getJournalEntries).mockClear();
    vi.mocked(api.getTree).mockClear();
    const { result } = renderHook(() => useTreeData("tree1", { scope: "shape" }), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.persons.get("p1")?.name).toBe("Alice");
    expect(result.current.relationships.size).toBe(1);
    expect(api.getEvents).not.toHaveBeenCalled();
    expect(api.getJournalEntries).not.toHaveBeenCalled();
    expect(api.getTree).not.toHaveBeenCalled();
    expect(result.current.treeName).toBeNull();
  });

  it("does not ask for the journal of a tree shared with the user", async () => {
    // The journal stays the owner's: the server refuses it to recipients, and
    // that refusal must not read as the tree failing to load.
    vi.mocked(api.getJournalEntries).mockClear();
    const { result } = renderHook(() => useTreeData("shared-tree"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(api.getJournalEntries).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    expect(result.current.journalEntries.size).toBe(0);
  });

  it("decrypts and returns persons after loading", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.persons.size).toBe(1);
    expect(result.current.persons.get("p1")?.name).toBe("Alice");
  });

  it("decrypts and returns tree name", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.treeName).toBe("Test Tree"));
  });

  it("decrypts and returns relationships", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.relationships.size).toBe(1);
    const rel = result.current.relationships.get("r1");
    expect(rel?.source_person_id).toBe("p1");
    expect(rel?.target_person_id).toBe("p2");
  });

  it("decrypts and returns events", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.events.size).toBe(1);
    expect(result.current.events.get("e1")?.title).toBe("Event");
  });

  it("decrypts and returns life events after loading", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.lifeEvents.size).toBe(1);
    const le = result.current.lifeEvents.get("le1");
    expect(le?.title).toBe("Graduated");
    expect(le?.person_ids).toEqual(["p1"]);
  });

  it("decrypts and returns turning points after loading", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.turningPoints.size).toBe(1);
    const tp = result.current.turningPoints.get("tp1");
    expect(tp?.title).toBe("Broke the cycle");
    expect(tp?.person_ids).toEqual(["p1"]);
  });

  it("decrypts and returns classifications after loading", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.classifications.size).toBe(1);
    const cls = result.current.classifications.get("cls1");
    expect(cls?.dsm_category).toBe("depressive");
    expect(cls?.person_ids).toEqual(["p1"]);
  });

  it("decrypts and returns patterns after loading", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.patterns.size).toBe(1);
    expect(result.current.patterns.get("pat1")?.name).toBe("Test Pattern");
  });

  it("decrypts and returns sibling groups after loading", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.siblingGroups.size).toBe(1);
    const sg = result.current.siblingGroups.get("sg1");
    expect(sg?.members).toHaveLength(1);
    expect(sg?.members[0].name).toBe("Sibling");
    expect(sg?.person_ids).toEqual(["p1"]);
  });

  it("decrypts and returns journal entries after loading", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.journalEntries.size).toBe(1);
    const entry = result.current.journalEntries.get("j1");
    expect(entry?.text).toBe("My first reflection");
    expect(entry?.created_at).toBe("2025-01-01T00:00:00Z");
  });

  it("returns no error on success", async () => {
    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBeNull();
  });

  it("surfaces tree query errors via result.error", async () => {
    const { getTree } = await import("../lib/api");
    vi.mocked(getTree).mockRejectedValueOnce(new Error("tree fetch failed"));

    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.error).not.toBeNull();
    expect(result.current.error?.message).toBe("tree fetch failed");
  });

  it("skips corrupt blobs and returns remaining data when decrypt fails for some items", async () => {
    const { getEvents } = await import("../lib/api");
    vi.mocked(getEvents).mockResolvedValueOnce([
      {
        id: "e1",
        person_ids: ["p1"],
        encrypted_data: JSON.stringify({
          title: "Good Event",
          description: "",
          category: "loss",
          approximate_date: "1990",
          severity: 3,
          tags: [],
        }),
      },
      { id: "e-corrupt", person_ids: ["p1"], encrypted_data: "CORRUPT_DATA" },
    ] as never);
    mockDecrypt.mockImplementation(async (blob: string) => {
      if (blob === "CORRUPT_DATA") throw new Error("Decrypt failed");
      return JSON.parse(blob);
    });

    const { result } = renderHook(() => useTreeData("tree1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Good event is returned, corrupt one is skipped
    expect(result.current.events.size).toBe(1);
    expect(result.current.events.get("e1")?.title).toBe("Good Event");
    expect(result.current.events.has("e-corrupt")).toBe(false);
    expect(result.current.error).toBeNull();

    // Sentry was notified
    expect(mockCaptureMessage).toHaveBeenCalledWith(
      "Failed to decrypt 1 linked entities",
      "warning",
    );
  });
});

describe("useTreeData corrupt blobs", () => {
  const CORRUPT = "CORRUPT_DATA";

  function corruptAware() {
    mockDecrypt.mockImplementation(async (blob: string) => {
      if (blob === CORRUPT) throw new Error("Decrypt failed");
      return JSON.parse(blob);
    });
  }

  it("skips a person that cannot be decrypted and reports it", async () => {
    corruptAware();
    vi.mocked(api.getPersons).mockResolvedValueOnce([
      {
        id: "p1",
        encrypted_data: JSON.stringify({ name: "Alice", birth_year: 1980 }),
      },
      { id: "p-corrupt", encrypted_data: CORRUPT },
    ] as never);

    const { result } = renderHook(() => useTreeData("tree1"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.persons.size).toBe(1);
    expect(result.current.persons.get("p1")?.name).toBe("Alice");
    expect(result.current.persons.has("p-corrupt")).toBe(false);
    expect(mockCaptureMessage).toHaveBeenCalledWith("Failed to decrypt 1 persons", "warning");
  });

  it("skips a relationship that cannot be decrypted and reports it", async () => {
    corruptAware();
    vi.mocked(api.getRelationships).mockResolvedValueOnce([
      {
        id: "r1",
        source_person_id: "p1",
        target_person_id: "p2",
        encrypted_data: JSON.stringify({ type: "partner", periods: [] }),
      },
      { id: "r-corrupt", source_person_id: "p1", target_person_id: "p3", encrypted_data: CORRUPT },
    ] as never);

    const { result } = renderHook(() => useTreeData("tree1"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.relationships.size).toBe(1);
    expect(result.current.relationships.has("r1")).toBe(true);
    expect(result.current.relationships.has("r-corrupt")).toBe(false);
    expect(mockCaptureMessage).toHaveBeenCalledWith("Failed to decrypt 1 relationships", "warning");
  });

  it("skips a journal entry that cannot be decrypted and reports it", async () => {
    corruptAware();
    vi.mocked(api.getJournalEntries).mockResolvedValueOnce([
      {
        id: "j1",
        encrypted_data: JSON.stringify({ text: "Kept", linked_entities: [] }),
        created_at: "2025-01-01T00:00:00Z",
        updated_at: "2025-01-02T00:00:00Z",
      },
      {
        id: "j-corrupt",
        encrypted_data: CORRUPT,
        created_at: "2025-01-01T00:00:00Z",
        updated_at: "2025-01-01T00:00:00Z",
      },
    ] as never);

    const { result } = renderHook(() => useTreeData("tree1"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.journalEntries.size).toBe(1);
    expect(result.current.journalEntries.get("j1")?.updated_at).toBe("2025-01-02T00:00:00Z");
    expect(result.current.journalEntries.has("j-corrupt")).toBe(false);
    expect(mockCaptureMessage).toHaveBeenCalledWith(
      "Failed to decrypt 1 journal entries",
      "warning",
    );
  });
});

describe("treeQueryKeys", () => {
  it("generates correct query keys", () => {
    expect(treeQueryKeys.tree("abc")).toEqual(["trees", "abc"]);
    expect(treeQueryKeys.persons("abc")).toEqual(["trees", "abc", "persons"]);
    expect(treeQueryKeys.relationships("abc")).toEqual(["trees", "abc", "relationships"]);
    expect(treeQueryKeys.events("abc")).toEqual(["trees", "abc", "events"]);
    expect(treeQueryKeys.lifeEvents("abc")).toEqual(["trees", "abc", "lifeEvents"]);
    expect(treeQueryKeys.turningPoints("abc")).toEqual(["trees", "abc", "turningPoints"]);
    expect(treeQueryKeys.classifications("abc")).toEqual(["trees", "abc", "classifications"]);
    expect(treeQueryKeys.patterns("abc")).toEqual(["trees", "abc", "patterns"]);
    expect(treeQueryKeys.journalEntries("abc")).toEqual(["trees", "abc", "journalEntries"]);
  });
});
