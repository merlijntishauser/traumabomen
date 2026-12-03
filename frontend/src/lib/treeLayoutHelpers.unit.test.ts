import * as dagre from "dagre";
import { describe, expect, it } from "vitest";
import type {
  DecryptedClassification,
  DecryptedEvent,
  DecryptedLifeEvent,
  DecryptedPerson,
  DecryptedRelationship,
  DecryptedSiblingGroup,
  DecryptedTurningPoint,
} from "../hooks/useTreeData";
import {
  LifeEventCategory,
  RelationshipType,
  TraumaCategory,
  TurningPointCategory,
} from "../types/domain";
import type { InferredSibling } from "./inferSiblings";
import {
  adjustEdgeOverlaps,
  assignMarkerShapes,
  buildBioParentData,
  buildEntityLookups,
  buildJunctionForks,
  buildPersonNodes,
  buildRelationshipEdges,
  buildSiblingGroupEdges,
  buildSiblingGroupNodes,
  computeCoupleColors,
  computeFriendY,
  findFriendOnlyIds,
  findMaxFamilyX,
  groupEdgesBySide,
  handleSide,
  isSiblingGroupVisible,
  layoutDagreGraph,
  MARKER_SHAPES,
  NODE_HEIGHT,
  NODE_WIDTH,
  pickHandles,
  positionFriendNodes,
  type RelationshipEdgeType,
  resolveNodePosition,
  SIBLING_GROUP_NODE_HEIGHT,
  SIBLING_GROUP_NODE_WIDTH,
} from "./treeLayoutHelpers";

function makePerson(
  id: string,
  name: string,
  position?: { x: number; y: number },
): DecryptedPerson {
  return {
    id,
    name,
    birth_year: 1980,
    birth_month: null,
    birth_day: null,
    death_year: null,
    death_month: null,
    death_day: null,
    cause_of_death: null,
    gender: "female",
    is_adopted: false,
    notes: null,
    position,
  };
}

function makeRel(
  id: string,
  type: RelationshipType,
  source: string,
  target: string,
): DecryptedRelationship {
  return {
    id,
    type,
    source_person_id: source,
    target_person_id: target,
    periods: [],
    active_period: null,
  };
}

// ---- pickHandles ----

describe("pickHandles", () => {
  it("returns bottom/top for vertical downward", () => {
    const result = pickHandles({ x: 0, y: 0 }, { x: 0, y: 100 }, true);
    expect(result.sourceHandle).toBe("bottom");
    expect(result.targetHandle).toBe("top");
  });

  it("returns top-source/bottom-target for vertical upward", () => {
    const result = pickHandles({ x: 0, y: 100 }, { x: 0, y: 0 }, true);
    expect(result.sourceHandle).toBe("top-source");
    expect(result.targetHandle).toBe("bottom-target");
  });

  it("returns right/left for horizontal rightward", () => {
    const result = pickHandles({ x: 0, y: 0 }, { x: 100, y: 0 }, false);
    expect(result.sourceHandle).toBe("right");
    expect(result.targetHandle).toBe("left");
  });

  it("returns left-source/right-target for horizontal leftward", () => {
    const result = pickHandles({ x: 100, y: 0 }, { x: 0, y: 0 }, false);
    expect(result.sourceHandle).toBe("left-source");
    expect(result.targetHandle).toBe("right-target");
  });
});

// ---- findFriendOnlyIds ----

describe("findFriendOnlyIds", () => {
  it("returns empty set when no relationships", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const result = findFriendOnlyIds(persons, new Map());
    expect(result.size).toBe(0);
  });

  it("identifies friend-only persons", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["p2", makePerson("p2", "Friend")],
    ]);
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Friend, "p1", "p2")]]);
    const result = findFriendOnlyIds(persons, rels);
    // Both p1 and p2 have no family edges, both are friend-only
    expect(result.has("p1")).toBe(true);
    expect(result.has("p2")).toBe(true);
  });

  it("does not flag persons with family edges", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Parent")],
      ["p2", makePerson("p2", "Child")],
      ["p3", makePerson("p3", "Friend")],
    ]);
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "p1", "p2")],
      ["r2", makeRel("r2", RelationshipType.Friend, "p1", "p3")],
    ]);
    const result = findFriendOnlyIds(persons, rels);
    expect(result.has("p1")).toBe(false); // has family edge
    expect(result.has("p2")).toBe(false); // has family edge
    expect(result.has("p3")).toBe(true); // friend-only
  });
});

// ---- buildBioParentData ----

describe("buildBioParentData", () => {
  it("returns empty maps for no relationships", () => {
    const result = buildBioParentData(new Map());
    expect(result.bioParentsOf.size).toBe(0);
    expect(result.coupleChildren.size).toBe(0);
  });

  it("tracks single parent (no couple formed)", () => {
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "parent1", "child1")],
    ]);
    const result = buildBioParentData(rels);
    expect(result.bioParentsOf.get("child1")?.size).toBe(1);
    expect(result.coupleChildren.size).toBe(0);
  });

  it("forms couple when child has two biological parents", () => {
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "mom", "child1")],
      ["r2", makeRel("r2", RelationshipType.BiologicalParent, "dad", "child1")],
    ]);
    const result = buildBioParentData(rels);
    expect(result.bioParentsOf.get("child1")?.size).toBe(2);
    expect(result.coupleChildren.size).toBe(1);
    const key = ["dad", "mom"].join("|"); // sorted
    expect(result.coupleChildren.get(key)).toContain("child1");
  });
});

// ---- layoutDagreGraph ----

describe("layoutDagreGraph", () => {
  it("handles empty persons", () => {
    const result = layoutDagreGraph(new Map(), new Map(), new Set());
    expect(result.graph.nodeCount()).toBe(0);
  });

  it("positions nodes in the graph", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["p2", makePerson("p2", "Bob")],
    ]);
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalParent, "p1", "p2")]]);
    const result = layoutDagreGraph(persons, rels, new Set());
    const n1 = result.graph.node("p1");
    const n2 = result.graph.node("p2");
    expect(n1).toBeDefined();
    expect(n2).toBeDefined();
    // Parent should be above child (lower Y)
    expect(n1.y).toBeLessThan(n2.y);
  });

  it("aligns partners at same Y level", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["p2", makePerson("p2", "Bob")],
    ]);
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Partner, "p1", "p2")]]);
    const result = layoutDagreGraph(persons, rels, new Set());
    const n1 = result.graph.node("p1");
    const n2 = result.graph.node("p2");
    expect(n1.y).toBe(n2.y);
    expect(result.partnerPairs).toHaveLength(1);
  });
});

// ---- positionFriendNodes ----

describe("positionFriendNodes", () => {
  it("returns empty map when no friends", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const result = positionFriendNodes(persons, new Map(), new Set(), graph);
    expect(result.size).toBe(0);
  });

  it("positions friends to the right of family tree", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["p2", makePerson("p2", "Friend")],
    ]);
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Friend, "p1", "p2")]]);
    const friendOnlyIds = new Set(["p2"]);
    const { graph } = layoutDagreGraph(persons, rels, friendOnlyIds);
    const result = positionFriendNodes(persons, rels, friendOnlyIds, graph);
    expect(result.has("p2")).toBe(true);
    const familyNode = graph.node("p1");
    expect(result.get("p2")!.x).toBeGreaterThan(familyNode.x);
  });

  it("avoids Y overlap between friend nodes", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["f1", makePerson("f1", "Friend1")],
      ["f2", makePerson("f2", "Friend2")],
    ]);
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.Friend, "p1", "f1")],
      ["r2", makeRel("r2", RelationshipType.Friend, "p1", "f2")],
    ]);
    const friendOnlyIds = new Set(["f1", "f2"]);
    const { graph } = layoutDagreGraph(persons, rels, friendOnlyIds);
    const result = positionFriendNodes(persons, rels, friendOnlyIds, graph);
    const positions = [...result.values()];
    expect(positions).toHaveLength(2);
    expect(Math.abs(positions[0].y - positions[1].y)).toBeGreaterThanOrEqual(NODE_HEIGHT);
  });
});

// ---- buildEntityLookups ----

describe("buildEntityLookups", () => {
  it("returns empty lookups for no entities", () => {
    const result = buildEntityLookups(new Map());
    expect(result.eventsByPerson.size).toBe(0);
    expect(result.lifeEventsByPerson.size).toBe(0);
    expect(result.turningPointsByPerson.size).toBe(0);
    expect(result.classificationsByPerson.size).toBe(0);
  });

  it("groups events by person", () => {
    const events = new Map<string, DecryptedEvent>([
      [
        "e1",
        {
          id: "e1",
          title: "Loss",
          description: "",
          category: TraumaCategory.Loss,
          approximate_date: "1990",
          severity: 3,
          tags: [],
          person_ids: ["p1"],
        },
      ],
      [
        "e2",
        {
          id: "e2",
          title: "War",
          description: "",
          category: TraumaCategory.War,
          approximate_date: "1945",
          severity: 5,
          tags: [],
          person_ids: ["p1", "p2"],
        },
      ],
    ]);
    const result = buildEntityLookups(events);
    expect(result.eventsByPerson.get("p1")?.length).toBe(2);
    expect(result.eventsByPerson.get("p2")?.length).toBe(1);
  });

  it("handles all four entity types", () => {
    const events = new Map<string, DecryptedEvent>([
      [
        "e1",
        {
          id: "e1",
          title: "T",
          description: "",
          category: TraumaCategory.Loss,
          approximate_date: "1990",
          severity: 1,
          tags: [],
          person_ids: ["p1"],
        },
      ],
    ]);
    const lifeEvents = new Map<string, DecryptedLifeEvent>([
      [
        "le1",
        {
          id: "le1",
          title: "L",
          description: "",
          category: LifeEventCategory.Family,
          approximate_date: "1990",
          impact: 1,
          tags: [],
          person_ids: ["p1"],
        },
      ],
    ]);
    const classifications = new Map<string, DecryptedClassification>([
      [
        "c1",
        {
          id: "c1",
          dsm_category: "mood",
          dsm_subcategory: null,
          status: "diagnosed",
          diagnosis_year: 2020,
          periods: [],
          notes: null,
          person_ids: ["p1"],
        },
      ],
    ]);
    const turningPoints = new Map<string, DecryptedTurningPoint>([
      [
        "tp1",
        {
          id: "tp1",
          title: "TP",
          description: "",
          category: TurningPointCategory.Recovery,
          approximate_date: "2010",
          significance: 8,
          tags: [],
          person_ids: ["p1"],
        },
      ],
    ]);
    const result = buildEntityLookups(events, lifeEvents, classifications, turningPoints);
    expect(result.eventsByPerson.get("p1")?.length).toBe(1);
    expect(result.lifeEventsByPerson.get("p1")?.length).toBe(1);
    expect(result.turningPointsByPerson.get("p1")?.length).toBe(1);
    expect(result.classificationsByPerson.get("p1")?.length).toBe(1);
  });

  it("groups turning points by person", () => {
    const turningPoints = new Map<string, DecryptedTurningPoint>([
      [
        "tp1",
        {
          id: "tp1",
          title: "TP1",
          description: "",
          category: TurningPointCategory.CycleBreaking,
          approximate_date: "2000",
          significance: 7,
          tags: [],
          person_ids: ["p1"],
        },
      ],
      [
        "tp2",
        {
          id: "tp2",
          title: "TP2",
          description: "",
          category: TurningPointCategory.Achievement,
          approximate_date: "2005",
          significance: 9,
          tags: [],
          person_ids: ["p1", "p2"],
        },
      ],
    ]);
    const result = buildEntityLookups(new Map(), undefined, undefined, turningPoints);
    expect(result.turningPointsByPerson.get("p1")?.length).toBe(2);
    expect(result.turningPointsByPerson.get("p2")?.length).toBe(1);
  });
});

// ---- buildPersonNodes ----

describe("buildPersonNodes", () => {
  it("creates nodes with correct structure", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const lookups = buildEntityLookups(new Map());
    const result = buildPersonNodes(persons, graph, new Set(), new Map(), lookups, null);
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0].id).toBe("p1");
    expect(result.nodes[0].type).toBe("person");
    expect(result.nodes[0].width).toBe(NODE_WIDTH);
    expect(result.nodes[0].height).toBe(NODE_HEIGHT);
  });

  it("marks friend-only nodes", () => {
    const persons = new Map([["f1", makePerson("f1", "Friend")]]);
    const { graph } = layoutDagreGraph(new Map(), new Map(), new Set(["f1"]));
    const lookups = buildEntityLookups(new Map());
    const friendPositions = new Map([["f1", { x: 500, y: 100 }]]);
    const result = buildPersonNodes(
      persons,
      graph,
      new Set(["f1"]),
      friendPositions,
      lookups,
      null,
    );
    expect(result.nodes[0].data.isFriendOnly).toBe(true);
  });

  it("selects the selected person", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const lookups = buildEntityLookups(new Map());
    const result = buildPersonNodes(persons, graph, new Set(), new Map(), lookups, "p1");
    expect(result.nodes[0].selected).toBe(true);
  });

  it("uses pinned position when available", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice", { x: 42, y: 99 })]]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const lookups = buildEntityLookups(new Map());
    const result = buildPersonNodes(persons, graph, new Set(), new Map(), lookups, null);
    expect(result.nodes[0].position).toEqual({ x: 42, y: 99 });
  });

  it("populates nodeCenter map", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const lookups = buildEntityLookups(new Map());
    const result = buildPersonNodes(persons, graph, new Set(), new Map(), lookups, null);
    expect(result.nodeCenter.has("p1")).toBe(true);
    const center = result.nodeCenter.get("p1")!;
    expect(center.x).toBe(result.nodes[0].position.x + NODE_WIDTH / 2);
    expect(center.y).toBe(result.nodes[0].position.y + NODE_HEIGHT / 2);
  });
});

// ---- buildJunctionForks ----

describe("buildJunctionForks", () => {
  it("returns empty when no couples", () => {
    const result = buildJunctionForks(new Map(), new Map(), new Map(), new Map());
    expect(result.forkPrimaryIds.size).toBe(0);
    expect(result.forkHiddenIds.size).toBe(0);
  });

  it("assigns primary and hidden fork edges", () => {
    const coupleChildren = new Map([["dad|mom", ["child1"]]]);
    const nodeCenter = new Map([
      ["dad", { x: 0, y: 0 }],
      ["mom", { x: 200, y: 0 }],
      ["child1", { x: 100, y: 200 }],
    ]);
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "dad", "child1")],
      ["r2", makeRel("r2", RelationshipType.BiologicalParent, "mom", "child1")],
    ]);
    const persons = new Map([
      ["dad", makePerson("dad", "Dad")],
      ["mom", makePerson("mom", "Mom")],
      ["child1", makePerson("child1", "Child")],
    ]);
    const result = buildJunctionForks(coupleChildren, nodeCenter, rels, persons);
    expect(result.forkPrimaryIds.size).toBe(1);
    expect(result.forkHiddenIds.size).toBe(1);
    expect(result.forkDataByEdge.size).toBe(1);
  });

  it("skips couples where parent nodes are missing", () => {
    const coupleChildren = new Map([["dad|mom", ["child1"]]]);
    const nodeCenter = new Map([["child1", { x: 100, y: 200 }]]);
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "dad", "child1")],
    ]);
    const result = buildJunctionForks(coupleChildren, nodeCenter, rels, new Map());
    expect(result.forkPrimaryIds.size).toBe(0);
  });
});

// ---- computeCoupleColors ----

describe("computeCoupleColors", () => {
  it("returns empty for no bio parents", () => {
    const result = computeCoupleColors(new Map());
    expect(result.childCoupleColor.size).toBe(0);
    expect(result.useCoupleColors).toBe(false);
  });

  it("does not enable couple colors for single couple", () => {
    const bioParentsOf = new Map([["child1", new Set(["mom", "dad"])]]);
    const result = computeCoupleColors(bioParentsOf);
    expect(result.childCoupleColor.size).toBe(1);
    expect(result.useCoupleColors).toBe(false);
  });

  it("enables couple colors and assigns distinct colors for 2+ couples", () => {
    const bioParentsOf = new Map([
      ["child1", new Set(["mom1", "dad1"])],
      ["child2", new Set(["mom2", "dad2"])],
    ]);
    const result = computeCoupleColors(bioParentsOf);
    expect(result.useCoupleColors).toBe(true);
    const color1 = result.childCoupleColor.get("child1");
    const color2 = result.childCoupleColor.get("child2");
    expect(color1).toBeDefined();
    expect(color2).toBeDefined();
    expect(color1).not.toBe(color2);
  });
});

// ---- buildRelationshipEdges ----

describe("buildRelationshipEdges", () => {
  const emptyForkData = new Map() as BuildEdgesParamsType["forkDataByEdge"];
  type BuildEdgesParamsType = Parameters<typeof buildRelationshipEdges>[0];

  it("creates edge for parent relationship", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalParent, "p1", "p2")]]);
    const persons = new Map([
      ["p1", makePerson("p1", "Parent")],
      ["p2", makePerson("p2", "Child")],
    ]);
    const nodeCenter = new Map([
      ["p1", { x: 90, y: 40 }],
      ["p2", { x: 90, y: 200 }],
    ]);
    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter,
      childCoupleColor: new Map(),
      useCoupleColors: false,
      forkDataByEdge: emptyForkData,
      forkHiddenIds: new Set(),
      inferred: [],
      edgeStyle: "curved",
    });
    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe("p1");
    expect(edges[0].target).toBe("p2");
    expect(edges[0].data?.relationship?.type).toBe(RelationshipType.BiologicalParent);
  });

  it("creates edge for partner relationship", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Partner, "p1", "p2")]]);
    const persons = new Map([
      ["p1", makePerson("p1", "A")],
      ["p2", makePerson("p2", "B")],
    ]);
    const nodeCenter = new Map([
      ["p1", { x: 0, y: 0 }],
      ["p2", { x: 200, y: 0 }],
    ]);
    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter,
      childCoupleColor: new Map(),
      useCoupleColors: false,
      forkDataByEdge: emptyForkData,
      forkHiddenIds: new Set(),
      inferred: [],
    });
    expect(edges).toHaveLength(1);
    expect(edges[0].data?.relationship?.type).toBe(RelationshipType.Partner);
  });

  it("creates inferred sibling edges", () => {
    const edges = buildRelationshipEdges({
      relationships: new Map(),
      persons: new Map([
        ["a", makePerson("a", "A")],
        ["b", makePerson("b", "B")],
      ]),
      nodeCenter: new Map([
        ["a", { x: 0, y: 0 }],
        ["b", { x: 200, y: 0 }],
      ]),
      childCoupleColor: new Map(),
      useCoupleColors: false,
      forkDataByEdge: emptyForkData,
      forkHiddenIds: new Set(),
      inferred: [{ personAId: "a", personBId: "b", type: "half_sibling", sharedParentIds: ["p"] }],
    });
    expect(edges).toHaveLength(1);
    expect(edges[0].id).toBe("inferred-a-b");
    expect(edges[0].data?.inferredType).toBe("half_sibling");
  });

  it("applies couple color to biological parent edge", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalParent, "p1", "child")]]);
    const persons = new Map([
      ["p1", makePerson("p1", "P")],
      ["child", makePerson("child", "C")],
    ]);
    const nodeCenter = new Map([
      ["p1", { x: 90, y: 40 }],
      ["child", { x: 90, y: 200 }],
    ]);
    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter,
      childCoupleColor: new Map([["child", "hsl(210, 60%, 55%)"]]),
      useCoupleColors: true,
      forkDataByEdge: emptyForkData,
      forkHiddenIds: new Set(),
      inferred: [],
    });
    expect(edges[0].data?.coupleColor).toBe("hsl(210, 60%, 55%)");
  });
});

// ---- adjustEdgeOverlaps ----

describe("adjustEdgeOverlaps", () => {
  function makeEdge(
    id: string,
    source: string,
    target: string,
    sourceHandle: string,
    targetHandle: string,
  ): RelationshipEdgeType {
    return {
      id,
      type: "relationship",
      source,
      target,
      sourceHandle,
      targetHandle,
      data: {},
    };
  }

  it("does nothing when edges do not overlap", () => {
    const edges = [makeEdge("e1", "a", "b", "bottom", "top")];
    const nodeCenter = new Map([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 0, y: 200 }],
    ]);
    adjustEdgeOverlaps(edges, nodeCenter, false);
    expect(edges[0].data?.sourceOffset).toBeUndefined();
    expect(edges[0].data?.targetOffset).toBeUndefined();
  });

  it("spreads offsets when edges share a handle side", () => {
    const edges = [
      makeEdge("e1", "a", "b", "bottom", "top"),
      makeEdge("e2", "a", "c", "bottom", "top"),
    ];
    const nodeCenter = new Map([
      ["a", { x: 100, y: 0 }],
      ["b", { x: 50, y: 200 }],
      ["c", { x: 150, y: 200 }],
    ]);
    adjustEdgeOverlaps(edges, nodeCenter, false);
    // Both edges share source "a" bottom handle -> should have offsets
    const offsets = edges.map((e) => e.data?.sourceOffset?.x ?? 0);
    expect(offsets[0]).not.toBe(offsets[1]);
  });

  it("assigns marker shapes when showMarkers is true", () => {
    const edges = [
      makeEdge("e1", "a", "b", "bottom", "top"),
      makeEdge("e2", "a", "c", "bottom", "top"),
    ];
    const nodeCenter = new Map([
      ["a", { x: 100, y: 0 }],
      ["b", { x: 50, y: 200 }],
      ["c", { x: 150, y: 200 }],
    ]);
    adjustEdgeOverlaps(edges, nodeCenter, true);
    const shapes = edges.map((e) => e.data?.markerShape);
    expect(shapes.every((s) => s !== undefined)).toBe(true);
    expect(MARKER_SHAPES).toContain(shapes[0]);
  });

  it("skips junction fork and junction hidden edges", () => {
    const edges: RelationshipEdgeType[] = [
      {
        id: "e1",
        type: "relationship",
        source: "a",
        target: "b",
        sourceHandle: "bottom",
        targetHandle: "top",
        data: {
          junctionFork: {
            parentIds: ["a", "x"],
            childIds: ["b"],
            parentNames: ["A", "X"],
            childNames: ["B"],
          },
        },
      },
      {
        id: "e2",
        type: "relationship",
        source: "a",
        target: "c",
        sourceHandle: "bottom",
        targetHandle: "top",
        data: { junctionHidden: true },
      },
    ];
    const nodeCenter = new Map([
      ["a", { x: 100, y: 0 }],
      ["b", { x: 50, y: 200 }],
      ["c", { x: 150, y: 200 }],
    ]);
    // Should not throw, and should not add offsets since junction edges are skipped
    adjustEdgeOverlaps(edges, nodeCenter, false);
    expect(edges[0].data?.sourceOffset).toBeUndefined();
    expect(edges[1].data?.sourceOffset).toBeUndefined();
  });

  it("spreads offsets on vertical (left/right) side groups", () => {
    // Two edges sharing a node on the "right" side
    const edges = [
      makeEdge("e1", "a", "b", "right", "left"),
      makeEdge("e2", "a", "c", "right", "left"),
    ];
    const nodeCenter = new Map([
      ["a", { x: 0, y: 100 }],
      ["b", { x: 300, y: 50 }],
      ["c", { x: 300, y: 150 }],
    ]);
    adjustEdgeOverlaps(edges, nodeCenter, false);
    // Both edges share source "a" right handle -> should have vertical (y) offsets
    const offsets = edges.map((e) => e.data?.sourceOffset?.y ?? 0);
    expect(offsets[0]).not.toBe(offsets[1]);
  });

  it("spreads target offsets when edges share a target handle", () => {
    // Two edges from different sources pointing to the same target
    const edges = [
      makeEdge("e1", "a", "c", "bottom", "top"),
      makeEdge("e2", "b", "c", "bottom", "top"),
    ];
    const nodeCenter = new Map([
      ["a", { x: 50, y: 0 }],
      ["b", { x: 150, y: 0 }],
      ["c", { x: 100, y: 200 }],
    ]);
    adjustEdgeOverlaps(edges, nodeCenter, false);
    // Both edges share target "c" top handle -> should have target offsets
    const offsets = edges.map((e) => e.data?.targetOffset?.x ?? 0);
    expect(offsets[0]).not.toBe(offsets[1]);
  });
});

// ---- handleSide ----

describe("handleSide", () => {
  it("returns top for top-prefixed handle", () => {
    expect(handleSide("top")).toBe("top");
    expect(handleSide("top-source")).toBe("top");
  });

  it("returns bottom for bottom-prefixed handle", () => {
    expect(handleSide("bottom")).toBe("bottom");
    expect(handleSide("bottom-target")).toBe("bottom");
  });

  it("returns left for left-prefixed handle", () => {
    expect(handleSide("left")).toBe("left");
    expect(handleSide("left-source")).toBe("left");
  });

  it("returns right for anything else", () => {
    expect(handleSide("right")).toBe("right");
    expect(handleSide("right-target")).toBe("right");
    expect(handleSide("unknown")).toBe("right");
  });
});

// ---- groupEdgesBySide ----

describe("groupEdgesBySide", () => {
  function makeEdge(
    id: string,
    source: string,
    target: string,
    sourceHandle: string,
    targetHandle: string,
  ): RelationshipEdgeType {
    return {
      id,
      type: "relationship",
      source,
      target,
      sourceHandle,
      targetHandle,
      data: {},
    };
  }

  it("groups edges by source and target node+side", () => {
    const edges = [
      makeEdge("e1", "a", "b", "bottom", "top"),
      makeEdge("e2", "a", "c", "bottom", "top"),
    ];
    const groups = groupEdgesBySide(edges);
    // "a:bottom" should have two entries (from e1 and e2 source)
    expect(groups.get("a:bottom")?.length).toBe(2);
    // "b:top" and "c:top" should each have one
    expect(groups.get("b:top")?.length).toBe(1);
    expect(groups.get("c:top")?.length).toBe(1);
  });

  it("skips junction fork edges", () => {
    const edges: RelationshipEdgeType[] = [
      {
        id: "e1",
        type: "relationship",
        source: "a",
        target: "b",
        sourceHandle: "bottom",
        targetHandle: "top",
        data: {
          junctionFork: {
            parentIds: ["a", "x"],
            childIds: ["b"],
            parentNames: ["A", "X"],
            childNames: ["B"],
          },
        },
      },
    ];
    const groups = groupEdgesBySide(edges);
    expect(groups.size).toBe(0);
  });

  it("skips junction hidden edges", () => {
    const edges: RelationshipEdgeType[] = [
      {
        id: "e1",
        type: "relationship",
        source: "a",
        target: "b",
        sourceHandle: "bottom",
        targetHandle: "top",
        data: { junctionHidden: true },
      },
    ];
    const groups = groupEdgesBySide(edges);
    expect(groups.size).toBe(0);
  });
});

// ---- assignMarkerShapes ----

describe("assignMarkerShapes", () => {
  function makeEdge(
    id: string,
    source: string,
    target: string,
    sourceHandle: string,
    targetHandle: string,
  ): RelationshipEdgeType {
    return {
      id,
      type: "relationship",
      source,
      target,
      sourceHandle,
      targetHandle,
      data: {},
    };
  }

  it("does not assign shapes when groups have single edges", () => {
    const edges = [makeEdge("e1", "a", "b", "bottom", "top")];
    const sideGroups = groupEdgesBySide(edges);
    assignMarkerShapes(edges, sideGroups);
    expect(edges[0].data?.markerShape).toBeUndefined();
  });

  it("assigns distinct shapes to overlapping edges", () => {
    const edges = [
      makeEdge("e1", "a", "b", "bottom", "top"),
      makeEdge("e2", "a", "c", "bottom", "top"),
      makeEdge("e3", "a", "d", "bottom", "top"),
    ];
    const sideGroups = groupEdgesBySide(edges);
    assignMarkerShapes(edges, sideGroups);
    const shapes = edges.map((e) => e.data?.markerShape);
    // All three should have shapes
    expect(shapes.every((s) => s !== undefined)).toBe(true);
    // All shapes should be from MARKER_SHAPES
    for (const s of shapes) {
      expect(MARKER_SHAPES).toContain(s);
    }
  });
});

// ---- resolveNodePosition ----

describe("resolveNodePosition", () => {
  function makeGraph(): dagre.graphlib.Graph {
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "TB" });
    g.setDefaultEdgeLabel(() => ({}));
    return g;
  }

  it("returns person.position when pinned", () => {
    const person = makePerson("p1", "Alice", { x: 42, y: 99 });
    const g = makeGraph();
    const result = resolveNodePosition(person, g, false, undefined);
    expect(result).toEqual({ x: 42, y: 99 });
  });

  it("returns friend position when provided (offset by half node size)", () => {
    const person = makePerson("p1", "Alice");
    const g = makeGraph();
    const result = resolveNodePosition(person, g, true, { x: 500, y: 200 });
    expect(result).toEqual({ x: 500 - NODE_WIDTH / 2, y: 200 - NODE_HEIGHT / 2 });
  });

  it("returns graph position for non-friend-only when in graph", () => {
    const person = makePerson("p1", "Alice");
    const g = makeGraph();
    g.setNode("p1", { width: NODE_WIDTH, height: NODE_HEIGHT, x: 300, y: 150 });
    const result = resolveNodePosition(person, g, false, undefined);
    expect(result).toEqual({ x: 300 - NODE_WIDTH / 2, y: 150 - NODE_HEIGHT / 2 });
  });

  it("returns (0,0) when friend-only with no friendPos and no graph position", () => {
    const person = makePerson("p1", "Alice");
    const g = makeGraph();
    const result = resolveNodePosition(person, g, true, undefined);
    expect(result).toEqual({ x: 0, y: 0 });
  });

  it("returns (0,0) when non-friend-only but not in graph", () => {
    const person = makePerson("p1", "Alice");
    const g = makeGraph();
    const result = resolveNodePosition(person, g, false, undefined);
    expect(result).toEqual({ x: 0, y: 0 });
  });

  it("prioritizes pinned position over friend position", () => {
    const person = makePerson("p1", "Alice", { x: 10, y: 20 });
    const g = makeGraph();
    const result = resolveNodePosition(person, g, true, { x: 500, y: 200 });
    expect(result).toEqual({ x: 10, y: 20 });
  });
});

// ---- findMaxFamilyX ----

describe("findMaxFamilyX", () => {
  it("returns 0 when no non-friend nodes", () => {
    const persons = new Map([["f1", makePerson("f1", "Friend")]]);
    const friendOnlyIds = new Set(["f1"]);
    const { graph } = layoutDagreGraph(new Map(), new Map(), new Set());
    const result = findMaxFamilyX(persons, friendOnlyIds, graph);
    expect(result).toBe(0);
  });

  it("returns rightmost x + half node width for family nodes", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["p2", makePerson("p2", "Bob")],
    ]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const result = findMaxFamilyX(persons, new Set(), graph);
    // Should be greater than 0 since dagre places nodes
    expect(result).toBeGreaterThan(0);
  });
});

// ---- computeFriendY ----

describe("computeFriendY", () => {
  it("returns 0 when friend has no connections in the graph", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Friend, "f1", "p1")]]);
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "TB" });
    g.setDefaultEdgeLabel(() => ({}));
    // p1 is NOT in the graph
    const result = computeFriendY("f1", rels, g, []);
    expect(result).toBe(0);
  });

  it("returns average Y of connected family members", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Friend, "f1", "p1")]]);
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "TB" });
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("p1", { width: NODE_WIDTH, height: NODE_HEIGHT, x: 100, y: 200 });
    const result = computeFriendY("f1", rels, g, []);
    expect(result).toBe(200);
  });

  it("avoids overlap with used Y positions", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Friend, "f1", "p1")]]);
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "TB" });
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("p1", { width: NODE_WIDTH, height: NODE_HEIGHT, x: 100, y: 200 });
    // Already a friend at y=200
    const result = computeFriendY("f1", rels, g, [200]);
    expect(result).toBeGreaterThan(200);
    expect(result).toBe(200 + NODE_HEIGHT + 20); // NODE_HEIGHT + FRIEND_Y_GAP
  });

  it("skips non-friend relationships", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalParent, "f1", "p1")]]);
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "TB" });
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("p1", { width: NODE_WIDTH, height: NODE_HEIGHT, x: 100, y: 200 });
    const result = computeFriendY("f1", rels, g, []);
    // No friend relationships, so connectedYs is empty, result is 0
    expect(result).toBe(0);
  });
});

// ---- buildPersonNodes edge cases ----

describe("buildPersonNodes additional cases", () => {
  it("sets isFriendOnly to undefined for non-friend nodes", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const lookups = buildEntityLookups(new Map());
    const result = buildPersonNodes(persons, graph, new Set(), new Map(), lookups, null);
    expect(result.nodes[0].data.isFriendOnly).toBeUndefined();
  });

  it("sets selected to false when selectedPersonId does not match", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const lookups = buildEntityLookups(new Map());
    const result = buildPersonNodes(persons, graph, new Set(), new Map(), lookups, "other");
    expect(result.nodes[0].selected).toBe(false);
  });

  it("attaches events, lifeEvents, turningPoints, and classifications to nodes", () => {
    const persons = new Map([["p1", makePerson("p1", "Alice")]]);
    const events = new Map<string, DecryptedEvent>([
      [
        "e1",
        {
          id: "e1",
          title: "T",
          description: "",
          category: TraumaCategory.Loss,
          approximate_date: "1990",
          severity: 1,
          tags: [],
          person_ids: ["p1"],
        },
      ],
    ]);
    const lifeEvents = new Map<string, DecryptedLifeEvent>([
      [
        "le1",
        {
          id: "le1",
          title: "L",
          description: "",
          category: LifeEventCategory.Family,
          approximate_date: "1990",
          impact: 1,
          tags: [],
          person_ids: ["p1"],
        },
      ],
    ]);
    const classifications = new Map<string, DecryptedClassification>([
      [
        "c1",
        {
          id: "c1",
          dsm_category: "mood",
          dsm_subcategory: null,
          status: "diagnosed",
          diagnosis_year: 2020,
          periods: [],
          notes: null,
          person_ids: ["p1"],
        },
      ],
    ]);
    const turningPoints = new Map<string, DecryptedTurningPoint>([
      [
        "tp1",
        {
          id: "tp1",
          title: "TP",
          description: "",
          category: TurningPointCategory.Recovery,
          approximate_date: "2010",
          significance: 8,
          tags: [],
          person_ids: ["p1"],
        },
      ],
    ]);
    const lookups = buildEntityLookups(events, lifeEvents, classifications, turningPoints);
    const { graph } = layoutDagreGraph(persons, new Map(), new Set());
    const result = buildPersonNodes(persons, graph, new Set(), new Map(), lookups, null);
    expect(result.nodes[0].data.events).toHaveLength(1);
    expect(result.nodes[0].data.lifeEvents).toHaveLength(1);
    expect(result.nodes[0].data.turningPoints).toHaveLength(1);
    expect(result.nodes[0].data.classifications).toHaveLength(1);
  });
});

// ---- buildJunctionForks edge cases ----

describe("buildJunctionForks additional cases", () => {
  it("skips couples where all children have no nodeCenter", () => {
    const coupleChildren = new Map([["dad|mom", ["child1"]]]);
    const nodeCenter = new Map([
      ["dad", { x: 0, y: 0 }],
      ["mom", { x: 200, y: 0 }],
      // child1 is NOT in nodeCenter
    ]);
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "dad", "child1")],
      ["r2", makeRel("r2", RelationshipType.BiologicalParent, "mom", "child1")],
    ]);
    const persons = new Map([
      ["dad", makePerson("dad", "Dad")],
      ["mom", makePerson("mom", "Mom")],
      ["child1", makePerson("child1", "Child")],
    ]);
    const result = buildJunctionForks(coupleChildren, nodeCenter, rels, persons);
    expect(result.forkPrimaryIds.size).toBe(0);
    expect(result.forkHiddenIds.size).toBe(0);
  });

  it("uses ? for unknown person names", () => {
    const coupleChildren = new Map([["dad|mom", ["child1"]]]);
    const nodeCenter = new Map([
      ["dad", { x: 0, y: 0 }],
      ["mom", { x: 200, y: 0 }],
      ["child1", { x: 100, y: 200 }],
    ]);
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "dad", "child1")],
      ["r2", makeRel("r2", RelationshipType.BiologicalParent, "mom", "child1")],
    ]);
    // Empty persons map -> names will be "?"
    const result = buildJunctionForks(coupleChildren, nodeCenter, rels, new Map());
    const forkData = result.forkDataByEdge.values().next().value;
    expect(forkData).toBeDefined();
    expect(forkData!.parentNames).toEqual(["?", "?"]);
    expect(forkData!.childNames).toEqual(["?"]);
  });
});

// ---- layoutDagreGraph additional cases ----

describe("layoutDagreGraph additional cases", () => {
  it("excludes friend-only nodes from the graph", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["f1", makePerson("f1", "Friend")],
    ]);
    const friendOnlyIds = new Set(["f1"]);
    const result = layoutDagreGraph(persons, new Map(), friendOnlyIds);
    expect(result.graph.node("p1")).toBeDefined();
    expect(result.graph.node("f1")).toBeUndefined();
  });

  it("handles sibling relationships with minlen 0", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "A")],
      ["p2", makePerson("p2", "B")],
    ]);
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalSibling, "p1", "p2")]]);
    const result = layoutDagreGraph(persons, rels, new Set());
    expect(result.graph.node("p1")).toBeDefined();
    expect(result.graph.node("p2")).toBeDefined();
  });
});

// ---- buildRelationshipEdges additional cases ----

describe("buildRelationshipEdges additional cases", () => {
  type BuildEdgesParamsType = Parameters<typeof buildRelationshipEdges>[0];
  const emptyForkData = new Map() as BuildEdgesParamsType["forkDataByEdge"];

  it("uses default handles when node positions are missing from nodeCenter", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Partner, "p1", "p2")]]);
    const persons = new Map([
      ["p1", makePerson("p1", "A")],
      ["p2", makePerson("p2", "B")],
    ]);
    // Empty nodeCenter -> resolveEdgeHandles falls back to defaultHandles
    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter: new Map(),
      childCoupleColor: new Map(),
      useCoupleColors: false,
      forkDataByEdge: emptyForkData,
      forkHiddenIds: new Set(),
      inferred: [],
    });
    expect(edges).toHaveLength(1);
    // Partner is not a parent type -> preferVertical=false -> default horizontal handles
    expect(edges[0].sourceHandle).toBe("right");
    expect(edges[0].targetHandle).toBe("left");
  });

  it("sets junctionHidden for hidden fork edges", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalParent, "p1", "c1")]]);
    const persons = new Map([
      ["p1", makePerson("p1", "P")],
      ["c1", makePerson("c1", "C")],
    ]);
    const nodeCenter = new Map([
      ["p1", { x: 90, y: 40 }],
      ["c1", { x: 90, y: 200 }],
    ]);
    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter,
      childCoupleColor: new Map(),
      useCoupleColors: false,
      forkDataByEdge: emptyForkData,
      forkHiddenIds: new Set(["r1"]),
      inferred: [],
    });
    expect(edges[0].data?.junctionHidden).toBe(true);
  });

  it("sets junctionFork data on fork primary edge", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalParent, "p1", "c1")]]);
    const persons = new Map([
      ["p1", makePerson("p1", "P")],
      ["c1", makePerson("c1", "C")],
    ]);
    const nodeCenter = new Map([
      ["p1", { x: 90, y: 40 }],
      ["c1", { x: 90, y: 200 }],
    ]);
    const forkData = {
      parentIds: ["p1", "p2"] as [string, string],
      childIds: ["c1"],
      parentNames: ["P", "P2"] as [string, string],
      childNames: ["C"],
    };
    const forkDataByEdge = new Map([["r1", forkData]]);
    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter,
      childCoupleColor: new Map(),
      useCoupleColors: false,
      forkDataByEdge,
      forkHiddenIds: new Set(),
      inferred: [],
    });
    expect(edges[0].data?.junctionFork).toBe(forkData);
  });

  it("does not set coupleColor for non-bio-parent edges", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Partner, "p1", "p2")]]);
    const persons = new Map([
      ["p1", makePerson("p1", "A")],
      ["p2", makePerson("p2", "B")],
    ]);
    const nodeCenter = new Map([
      ["p1", { x: 0, y: 0 }],
      ["p2", { x: 200, y: 0 }],
    ]);
    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter,
      childCoupleColor: new Map([["p2", "hsl(0,0%,0%)"]]),
      useCoupleColors: true,
      forkDataByEdge: emptyForkData,
      forkHiddenIds: new Set(),
      inferred: [],
    });
    expect(edges[0].data?.coupleColor).toBeUndefined();
  });
});

// ---- buildSiblingGroupNodes ----

function makeSiblingGroup(
  id: string,
  personIds: string[],
  position?: { x: number; y: number },
): DecryptedSiblingGroup {
  return {
    id,
    person_ids: personIds,
    members: [{ name: "Sib", birth_year: 1990 }],
    position,
  };
}

describe("buildSiblingGroupNodes", () => {
  it("uses saved position when available", () => {
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["p1"], { x: 100, y: 200 }));

    // Graph with a dagre position that should be ignored
    const g = new dagre.graphlib.Graph();
    g.setGraph({});
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("sibling-group-sg1", { x: 500, y: 600, width: 140, height: 50 });

    const nodes = buildSiblingGroupNodes(groups, g);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].position).toEqual({ x: 100, y: 200 });
  });

  it("falls back to dagre position when no saved position", () => {
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["p1"]));

    const g = new dagre.graphlib.Graph();
    g.setGraph({});
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("sibling-group-sg1", { x: 500, y: 600, width: 140, height: 50 });

    const nodes = buildSiblingGroupNodes(groups, g);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].position).toEqual({
      x: 500 - SIBLING_GROUP_NODE_WIDTH / 2,
      y: 600 - SIBLING_GROUP_NODE_HEIGHT / 2,
    });
  });

  it("skips groups with no person_ids", () => {
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", []));

    const g = new dagre.graphlib.Graph();
    g.setGraph({});

    const nodes = buildSiblingGroupNodes(groups, g);
    expect(nodes).toHaveLength(0);
  });

  it("skips groups whose members are all promoted (empty members)", () => {
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", { id: "sg1", person_ids: ["p1", "p2"], members: [] });

    const g = new dagre.graphlib.Graph();
    g.setGraph({});
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("sibling-group-sg1", { x: 500, y: 600, width: 140, height: 50 });

    const nodes = buildSiblingGroupNodes(groups, g);
    expect(nodes).toHaveLength(0);
  });
});

describe("isSiblingGroupVisible", () => {
  it("is visible with an anchor person and at least one member", () => {
    expect(
      isSiblingGroupVisible({
        id: "g",
        person_ids: ["p1"],
        members: [{ name: "Sib", birth_year: null }],
      }),
    ).toBe(true);
  });

  it("is hidden once all members are promoted (empty members)", () => {
    expect(isSiblingGroupVisible({ id: "g", person_ids: ["p1", "p2"], members: [] })).toBe(false);
  });

  it("is hidden without any anchor person", () => {
    expect(
      isSiblingGroupVisible({
        id: "g",
        person_ids: [],
        members: [{ name: "Sib", birth_year: null }],
      }),
    ).toBe(false);
  });
});

// ---- buildSiblingGroupEdges ----

describe("buildSiblingGroupEdges", () => {
  function graphWithNodes(ids: string[]): dagre.graphlib.Graph {
    const g = new dagre.graphlib.Graph();
    g.setGraph({});
    g.setDefaultEdgeLabel(() => ({}));
    for (const id of ids) g.setNode(id, { width: 10, height: 10 });
    return g;
  }

  it("returns empty when no sibling groups are provided", () => {
    const g = graphWithNodes(["p1"]);
    expect(buildSiblingGroupEdges(new Map(), new Map(), g)).toEqual([]);
  });

  it("returns empty when group has no person_ids", () => {
    const g = graphWithNodes(["p1"]);
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", []));
    expect(buildSiblingGroupEdges(groups, new Map(), g)).toEqual([]);
  });

  it("returns empty when sibling-group node is not yet in the graph", () => {
    const g = graphWithNodes(["p1"]); // no "sibling-group-sg1"
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["p1"]));
    expect(buildSiblingGroupEdges(groups, new Map(), g)).toEqual([]);
  });

  it("connects sibling-group node to the first in-graph parent", () => {
    const g = graphWithNodes(["parent", "child", "sibling-group-sg1"]);
    const rels = new Map<string, DecryptedRelationship>();
    rels.set("r1", makeRel("r1", RelationshipType.BiologicalParent, "parent", "child"));
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["child"]));

    const edges = buildSiblingGroupEdges(groups, rels, g);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({
      id: "edge-sg-sg1",
      source: "parent",
      target: "sibling-group-sg1",
    });
    // Edges are dashed overlays.
    expect(edges[0].style?.strokeDasharray).toBe("6 3");
  });

  it("anchors under a biological parent rather than a step-parent recorded first", () => {
    const g = graphWithNodes(["step", "mum", "child", "sibling-group-sg1"]);
    const rels = new Map<string, DecryptedRelationship>();
    // The step-parent edge is recorded before the biological one; the group
    // should still anchor under the biological parent.
    rels.set("r1", makeRel("r1", RelationshipType.StepParent, "step", "child"));
    rels.set("r2", makeRel("r2", RelationshipType.BiologicalParent, "mum", "child"));
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["child"]));

    const edges = buildSiblingGroupEdges(groups, rels, g);
    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe("mum");
  });

  it("falls back to the first person in the group when no parent is in-graph", () => {
    // Group member has a parent, but that parent is missing from the graph, so
    // the fallback source is the first person in the group.
    const g = graphWithNodes(["child", "sibling-group-sg1"]);
    const rels = new Map<string, DecryptedRelationship>();
    rels.set("r1", makeRel("r1", RelationshipType.BiologicalParent, "orphaned-parent", "child"));
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["child"]));

    const edges = buildSiblingGroupEdges(groups, rels, g);
    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe("child");
    expect(edges[0].target).toBe("sibling-group-sg1");
  });

  it("falls back to first person when relationships have no parent entries at all", () => {
    const g = graphWithNodes(["solo", "sibling-group-sg1"]);
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["solo"]));
    const edges = buildSiblingGroupEdges(groups, new Map(), g);
    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe("solo");
  });

  it("emits no edge when the group has no members left (all promoted)", () => {
    const g = graphWithNodes(["parent", "child", "sibling-group-sg1"]);
    const rels = new Map<string, DecryptedRelationship>();
    rels.set("r1", makeRel("r1", RelationshipType.BiologicalParent, "parent", "child"));
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", { id: "sg1", person_ids: ["child"], members: [] });
    expect(buildSiblingGroupEdges(groups, rels, g)).toEqual([]);
  });

  it("emits one edge per group across a mixed batch", () => {
    const g = graphWithNodes([
      "parentA",
      "childA",
      "childB",
      "sibling-group-sg1",
      "sibling-group-sg2",
    ]);
    const rels = new Map<string, DecryptedRelationship>();
    rels.set("r1", makeRel("r1", RelationshipType.BiologicalParent, "parentA", "childA"));
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["childA"]));
    groups.set("sg2", makeSiblingGroup("sg2", ["childB"]));

    const edges = buildSiblingGroupEdges(groups, rels, g);
    expect(edges).toHaveLength(2);
    const byTarget = new Map(edges.map((e) => [e.target, e.source]));
    expect(byTarget.get("sibling-group-sg1")).toBe("parentA");
    expect(byTarget.get("sibling-group-sg2")).toBe("childB");
  });
});

// ---- layoutDagreGraph: overlap resolution ----

describe("layoutDagreGraph overlap resolution", () => {
  it("separates siblings that dagre placed at an identical x on the same rank", () => {
    // Two children of one parent end up at the same x after partner-pair
    // alignment in pathological cases. resolveOverlaps should push the second
    // sibling to the right by at least NODE_WIDTH + 20.
    const persons = new Map<string, DecryptedPerson>([
      ["mum", makePerson("mum", "Mum")],
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
    ]);
    const rels = new Map<string, DecryptedRelationship>();
    rels.set("r1", makeRel("r1", RelationshipType.BiologicalParent, "mum", "a"));
    rels.set("r2", makeRel("r2", RelationshipType.BiologicalParent, "mum", "b"));

    const { graph } = layoutDagreGraph(persons, rels, new Set());
    const na = graph.node("a");
    const nb = graph.node("b");
    expect(na).toBeDefined();
    expect(nb).toBeDefined();
    // After resolveOverlaps, siblings on the same rank must be at least
    // NODE_WIDTH + 20 apart.
    const [left, right] = na.x <= nb.x ? [na, nb] : [nb, na];
    expect(right.x - left.x).toBeGreaterThanOrEqual(NODE_WIDTH + 20);
  });

  it("attaches the sibling group to an in-graph parent when one exists", () => {
    const persons = new Map<string, DecryptedPerson>([
      ["mum", makePerson("mum", "Mum")],
      ["a", makePerson("a", "A")],
    ]);
    const rels = new Map<string, DecryptedRelationship>();
    rels.set("r1", makeRel("r1", RelationshipType.BiologicalParent, "mum", "a"));
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["a"]));

    const { graph } = layoutDagreGraph(persons, rels, new Set(), undefined, groups);
    expect(graph.hasNode("sibling-group-sg1")).toBe(true);
    // Edge should originate at the parent, not at the sibling itself.
    const inEdges = graph.inEdges("sibling-group-sg1") ?? [];
    expect(inEdges.some((e) => e.v === "mum")).toBe(true);
  });

  it("anchors sibling group to first person when no parent is present in the graph", () => {
    // No parent relationships: addSiblingGroupNodes' fallback path fires
    // (setEdge with minlen: 0 at line 314).
    const persons = new Map<string, DecryptedPerson>([["loner", makePerson("loner", "Loner")]]);
    const groups = new Map<string, DecryptedSiblingGroup>();
    groups.set("sg1", makeSiblingGroup("sg1", ["loner"]));

    const { graph } = layoutDagreGraph(persons, new Map(), new Set(), undefined, groups);
    expect(graph.hasNode("sibling-group-sg1")).toBe(true);
    const inEdges = graph.inEdges("sibling-group-sg1") ?? [];
    // Edge originates at the loner (the fallback anchor).
    expect(inEdges.some((e) => e.v === "loner")).toBe(true);
  });

  it("spreads overlapping siblings on the same rank when dagre stacks them", () => {
    // With many siblings sharing a single parent, dagre often crowds the row.
    // resolveOverlaps must ensure a minimum horizontal gap between every pair.
    const persons = new Map<string, DecryptedPerson>();
    const rels = new Map<string, DecryptedRelationship>();
    persons.set("mum", makePerson("mum", "Mum"));
    for (let i = 0; i < 6; i++) {
      const id = `c${i}`;
      persons.set(id, makePerson(id, `C${i}`));
      rels.set(`r-${id}`, makeRel(`r-${id}`, RelationshipType.BiologicalParent, "mum", id));
    }

    const { graph } = layoutDagreGraph(persons, rels, new Set());
    const xs = [0, 1, 2, 3, 4, 5].map((i) => graph.node(`c${i}`)!.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      // Each consecutive sibling is at least NODE_WIDTH apart — proves the
      // overlap-resolution pass ran (line 406 territory).
      expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(NODE_WIDTH - 1);
    }
  });

  it("aligns partners on the same y coordinate after layout", () => {
    // Partner edges feed partnerPairs; layoutDagreGraph averages their y via
    // alignPartnerPair (line 358-359).
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
      ["c", makePerson("c", "Child")],
    ]);
    const rels = new Map<string, DecryptedRelationship>();
    rels.set("r-partner", makeRel("r-partner", RelationshipType.Partner, "a", "b"));
    rels.set("r-a", makeRel("r-a", RelationshipType.BiologicalParent, "a", "c"));
    rels.set("r-b", makeRel("r-b", RelationshipType.BiologicalParent, "b", "c"));

    const { graph, partnerPairs } = layoutDagreGraph(persons, rels, new Set());
    expect(partnerPairs.length).toBeGreaterThan(0);
    const na = graph.node("a");
    const nb = graph.node("b");
    expect(na.y).toBe(nb.y);
  });
});

// ---- Coverage of previously unexercised paths ----

describe("layoutDagreGraph with inferred siblings", () => {
  it("adds a zero-length edge between two inferred siblings in the graph", () => {
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
    ]);
    const inferred: InferredSibling[] = [
      { personAId: "a", personBId: "b", type: "full_sibling", sharedParentIds: ["p"] },
    ];

    const { graph } = layoutDagreGraph(
      persons,
      new Map<string, DecryptedRelationship>(),
      new Set<string>(),
      inferred,
    );

    expect(graph.hasEdge("a", "b")).toBe(true);
    expect(graph.edge("a", "b")).toMatchObject({ minlen: 0 });
  });

  it("skips an inferred sibling whose counterpart is not a node", () => {
    const persons = new Map<string, DecryptedPerson>([["a", makePerson("a", "A")]]);
    const inferred: InferredSibling[] = [
      { personAId: "a", personBId: "ghost", type: "half_sibling", sharedParentIds: ["p"] },
    ];

    const { graph } = layoutDagreGraph(
      persons,
      new Map<string, DecryptedRelationship>(),
      new Set<string>(),
      inferred,
    );

    expect(graph.hasEdge("a", "ghost")).toBe(false);
    expect(graph.hasNode("a")).toBe(true);
  });

  it("leaves an invisible sibling group out of the graph", () => {
    const persons = new Map<string, DecryptedPerson>([["a", makePerson("a", "A")]]);
    // No members: isSiblingGroupVisible is false, so it must not be laid out.
    const empty: DecryptedSiblingGroup = { id: "sg1", person_ids: ["a"], members: [] };
    const groups = new Map<string, DecryptedSiblingGroup>([["sg1", empty]]);

    const { graph } = layoutDagreGraph(
      persons,
      new Map<string, DecryptedRelationship>(),
      new Set<string>(),
      undefined,
      groups,
    );

    expect(graph.hasNode("sibling-group-sg1")).toBe(false);
  });
});

describe("resolveEdgeHandles fallback", () => {
  it("falls back to bottom/top for a parent edge with unknown node positions", () => {
    const rels = new Map<string, DecryptedRelationship>([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "a", "b")],
    ]);
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
    ]);

    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      // Empty: neither endpoint has a centre, so the handles fall back.
      nodeCenter: new Map<string, { x: number; y: number }>(),
      childCoupleColor: new Map<string, string>(),
      useCoupleColors: false,
      forkDataByEdge: new Map(),
      forkHiddenIds: new Set<string>(),
      inferred: [],
    });

    expect(edges).toHaveLength(1);
    expect(edges[0].sourceHandle).toBe("bottom");
    expect(edges[0].targetHandle).toBe("top");
  });

  it("falls back to right/left for a non-parent edge with unknown node positions", () => {
    const rels = new Map<string, DecryptedRelationship>([
      ["r1", makeRel("r1", RelationshipType.Friend, "a", "b")],
    ]);
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
    ]);

    const edges = buildRelationshipEdges({
      relationships: rels,
      persons,
      nodeCenter: new Map<string, { x: number; y: number }>(),
      childCoupleColor: new Map<string, string>(),
      useCoupleColors: false,
      forkDataByEdge: new Map(),
      forkHiddenIds: new Set<string>(),
      inferred: [],
    });

    expect(edges[0].sourceHandle).toBe("right");
    expect(edges[0].targetHandle).toBe("left");
  });
});

describe("assignMarkerShapes reuse", () => {
  it("keeps the first marker when an edge appears in two side groups", () => {
    const edges = [
      { id: "e1", source: "a", target: "b", data: {} },
      { id: "e2", source: "a", target: "c", data: {} },
      { id: "e3", source: "a", target: "d", data: {} },
    ] as unknown as RelationshipEdgeType[];

    // e1 sits in both groups; the second pass must not overwrite its marker.
    const sideGroups = new Map<string, { edgeIdx: number; end: "source" | "target" }[]>([
      [
        "a:right",
        [
          { edgeIdx: 0, end: "source" },
          { edgeIdx: 1, end: "source" },
        ],
      ],
      [
        "a:bottom",
        [
          { edgeIdx: 0, end: "source" },
          { edgeIdx: 2, end: "source" },
        ],
      ],
    ]);

    assignMarkerShapes(edges, sideGroups as never);

    const first = edges[0].data?.markerShape;
    expect(first).toBeDefined();
    expect(MARKER_SHAPES).toContain(first as string);
  });
});

describe("buildSiblingGroupNodes without a laid-out node", () => {
  it("skips a visible group that has neither a saved position nor a graph node", () => {
    const groups = new Map<string, DecryptedSiblingGroup>([
      ["sg1", makeSiblingGroup("sg1", ["p1"])],
    ]);
    // Empty graph: the group has no dagre position to fall back on.
    const graph = new dagre.graphlib.Graph();
    graph.setGraph({});

    expect(buildSiblingGroupNodes(groups, graph)).toEqual([]);
  });
});

describe("buildJunctionForks edge classification", () => {
  it("marks the first parent edge primary and hides the rest of the couple's edges", () => {
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
      ["c", makePerson("c", "Child")],
    ]);
    const rels = new Map<string, DecryptedRelationship>([
      ["r-a", makeRel("r-a", RelationshipType.BiologicalParent, "a", "c")],
      ["r-b", makeRel("r-b", RelationshipType.BiologicalParent, "b", "c")],
      // Ignored: not a biological parent edge for this couple.
      ["r-x", makeRel("r-x", RelationshipType.Friend, "a", "b")],
    ]);
    const nodeCenter = new Map<string, { x: number; y: number }>([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 200, y: 0 }],
      ["c", { x: 100, y: 200 }],
    ]);
    const coupleChildren = new Map<string, string[]>([["a|b", ["c"]]]);

    const result = buildJunctionForks(coupleChildren, nodeCenter, rels, persons);

    // One edge carries the fork; the other is hidden behind it.
    expect(result.forkPrimaryIds.size).toBe(1);
    expect(result.forkHiddenIds.size).toBe(1);
    expect([...result.forkPrimaryIds][0]).not.toBe([...result.forkHiddenIds][0]);

    const primaryId = [...result.forkPrimaryIds][0];
    expect(result.forkDataByEdge.get(primaryId)).toMatchObject({
      parentIds: ["a", "b"],
      childIds: ["c"],
      parentNames: ["A", "B"],
      childNames: ["Child"],
    });
    expect(result.forkDataByEdge.has([...result.forkHiddenIds][0])).toBe(false);
  });
});

describe("adjustEdgeOverlaps spreading", () => {
  function edge(
    id: string,
    source: string,
    target: string,
    sourceHandle: string,
    targetHandle: string,
  ): RelationshipEdgeType {
    return {
      id,
      source,
      target,
      sourceHandle,
      targetHandle,
      data: {},
    } as unknown as RelationshipEdgeType;
  }

  it("spreads shared left/right target handles along y", () => {
    // Both edges arrive at c's left handle: a left/right side spreads
    // vertically, so the offsets differ in y and share x.
    const edges = [edge("e1", "a", "c", "right", "left"), edge("e2", "b", "c", "right", "left")];
    const nodeCenter = new Map<string, { x: number; y: number }>([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 0, y: 100 }],
      ["c", { x: 300, y: 50 }],
    ]);

    adjustEdgeOverlaps(edges, nodeCenter, false);

    const o1 = edges[0].data?.targetOffset as { x: number; y: number };
    const o2 = edges[1].data?.targetOffset as { x: number; y: number };
    expect(o1.x).toBe(0);
    expect(o2.x).toBe(0);
    expect(o1.y).not.toBe(o2.y);
  });

  it("keeps the original order when an edge's far endpoint has no centre", () => {
    // e2's target is absent from nodeCenter, so the comparator cannot order
    // the pair and leaves them as they are rather than throwing.
    const edges = [
      edge("e1", "a", "c", "bottom", "top"),
      edge("e2", "a", "ghost", "bottom", "top"),
    ];
    const nodeCenter = new Map<string, { x: number; y: number }>([
      ["a", { x: 0, y: 0 }],
      ["c", { x: 100, y: 200 }],
    ]);

    expect(() => adjustEdgeOverlaps(edges, nodeCenter, false)).not.toThrow();

    // Shared bottom handle on "a": a top/bottom side spreads horizontally.
    const o1 = edges[0].data?.sourceOffset as { x: number; y: number };
    const o2 = edges[1].data?.sourceOffset as { x: number; y: number };
    expect(o1.y).toBe(0);
    expect(o2.y).toBe(0);
    expect(o1.x).not.toBe(o2.x);
  });
});

describe("buildJunctionForks filtering", () => {
  it("ignores parent edges from outside the couple and to children of other couples", () => {
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
      ["c", makePerson("c", "Child")],
      ["z", makePerson("z", "Outsider")],
      ["other", makePerson("other", "Other child")],
    ]);
    const rels = new Map<string, DecryptedRelationship>([
      ["r-a", makeRel("r-a", RelationshipType.BiologicalParent, "a", "c")],
      // Parent edge from someone who is not in this couple.
      ["r-z", makeRel("r-z", RelationshipType.BiologicalParent, "z", "c")],
      // Parent edge from a couple member, but to a child outside the couple.
      ["r-a2", makeRel("r-a2", RelationshipType.BiologicalParent, "a", "other")],
    ]);
    const nodeCenter = new Map<string, { x: number; y: number }>([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 200, y: 0 }],
      ["c", { x: 100, y: 200 }],
      ["z", { x: 400, y: 0 }],
      ["other", { x: 500, y: 200 }],
    ]);
    const coupleChildren = new Map<string, string[]>([["a|b", ["c"]]]);

    const result = buildJunctionForks(coupleChildren, nodeCenter, rels, persons);

    // Only r-a belongs to this couple and child, so nothing is hidden.
    expect([...result.forkPrimaryIds]).toEqual(["r-a"]);
    expect(result.forkHiddenIds.size).toBe(0);
  });
});

describe("layoutDagreGraph partner alignment guards", () => {
  it("skips alignment when a partner was excluded from the graph", () => {
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
    ]);
    const rels = new Map<string, DecryptedRelationship>([
      ["r1", makeRel("r1", RelationshipType.Partner, "a", "b")],
    ]);

    // "b" is excluded from the graph, so the pair has no node to align to.
    const { graph, partnerPairs } = layoutDagreGraph(persons, rels, new Set(["b"]));

    expect(partnerPairs).toEqual([["a", "b"]]);
    expect(graph.hasNode("b")).toBe(false);
    expect(graph.node("a")).toBeDefined();
  });
});

describe("buildBioParentData ignoring other relationship types", () => {
  it("does not count partners or step-parents as biological parents", () => {
    const rels = new Map([
      ["r1", makeRel("r1", RelationshipType.Partner, "a", "b")],
      ["r2", makeRel("r2", RelationshipType.StepParent, "a", "kid")],
    ]);
    const result = buildBioParentData(rels);
    expect(result.bioParentsOf.size).toBe(0);
    expect(result.coupleChildren.size).toBe(0);
  });
});

describe("layoutDagreGraph sibling group anchoring", () => {
  it("anchors under the biological parent even when a step-parent and a partner edge are recorded first", () => {
    const persons = new Map<string, DecryptedPerson>([
      ["step", makePerson("step", "Step")],
      ["mum", makePerson("mum", "Mum")],
      ["a", makePerson("a", "A")],
    ]);
    const rels = new Map<string, DecryptedRelationship>([
      ["r0", makeRel("r0", RelationshipType.Partner, "step", "mum")],
      ["r1", makeRel("r1", RelationshipType.StepParent, "step", "a")],
      ["r2", makeRel("r2", RelationshipType.BiologicalParent, "mum", "a")],
    ]);
    const groups = new Map([["sg1", makeSiblingGroup("sg1", ["a"])]]);

    const { graph } = layoutDagreGraph(persons, rels, new Set(), undefined, groups);
    const parents = (graph.inEdges("sibling-group-sg1") ?? []).map((e) => e.v);
    expect(parents).toEqual(["mum"]);
  });

  it("adds no edge when the group's first person is not part of the graph", () => {
    const persons = new Map<string, DecryptedPerson>([["fr", makePerson("fr", "Friend")]]);
    const groups = new Map([["sg1", makeSiblingGroup("sg1", ["fr"])]]);

    const { graph } = layoutDagreGraph(persons, new Map(), new Set(["fr"]), undefined, groups);
    expect(graph.hasNode("sibling-group-sg1")).toBe(true);
    expect(graph.inEdges("sibling-group-sg1")).toEqual([]);
  });
});

describe("layoutDagreGraph partner spacing", () => {
  it("pushes partners that dagre placed too close apart and levels them", () => {
    const persons = new Map<string, DecryptedPerson>();
    for (const id of ["m", "a", "c", "b"]) persons.set(id, makePerson(id, id));
    const rels = new Map<string, DecryptedRelationship>([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "m", "a")],
      ["r2", makeRel("r2", RelationshipType.BiologicalParent, "m", "c")],
      ["r3", makeRel("r3", RelationshipType.Partner, "c", "b")],
    ]);

    const { graph } = layoutDagreGraph(persons, rels, new Set());
    const c = graph.node("c");
    const b = graph.node("b");
    expect(c.y).toBe(b.y);
    expect(Math.abs(c.x - b.x)).toBe(NODE_WIDTH + 20);
  });

  it("keeps people on one rank apart when partner alignment moved them together", () => {
    const persons = new Map<string, DecryptedPerson>();
    for (const id of ["p0", "p1", "p2", "p3"]) persons.set(id, makePerson(id, id));
    const rels = new Map<string, DecryptedRelationship>([
      ["r1", makeRel("r1", RelationshipType.BiologicalParent, "p0", "p2")],
      ["r2", makeRel("r2", RelationshipType.BiologicalParent, "p2", "p3")],
      ["r3", makeRel("r3", RelationshipType.Partner, "p0", "p1")],
      ["r4", makeRel("r4", RelationshipType.Partner, "p3", "p1")],
      ["r5", makeRel("r5", RelationshipType.Partner, "p2", "p1")],
    ]);

    const { graph } = layoutDagreGraph(persons, rels, new Set());
    const ids = ["p0", "p1", "p2", "p3"];
    for (const x of ids) {
      for (const y of ids) {
        if (x >= y) continue;
        const nx = graph.node(x);
        const ny = graph.node(y);
        if (Math.abs(nx.y - ny.y) <= NODE_HEIGHT / 2) {
          expect(Math.abs(nx.x - ny.x)).toBeGreaterThanOrEqual(NODE_WIDTH + 20);
        }
      }
    }
    expect(Math.abs(graph.node("p2").x - graph.node("p3").x)).toBe(NODE_WIDTH + 20);
  });
});

describe("layoutDagreGraph with a relationship to an unknown person", () => {
  it("does not throw and leaves the placeholder node unpositioned", () => {
    const persons = new Map<string, DecryptedPerson>([
      ["a", makePerson("a", "A")],
      ["b", makePerson("b", "B")],
    ]);
    const rels = new Map([["r1", makeRel("r1", RelationshipType.BiologicalParent, "a", "ghost")]]);

    const { graph } = layoutDagreGraph(persons, rels, new Set());
    expect(graph.hasNode("ghost")).toBe(true);
    expect(graph.node("ghost")).toBeUndefined();
    expect(graph.node("a").x).toBeDefined();
    expect(graph.node("b").x).toBeDefined();
  });
});

describe("findMaxFamilyX with persons missing from the graph", () => {
  it("ignores family persons that have no laid-out node", () => {
    const persons = new Map([
      ["p1", makePerson("p1", "Alice")],
      ["p2", makePerson("p2", "Bob")],
    ]);
    const { graph } = layoutDagreGraph(new Map([["p1", persons.get("p1")!]]), new Map(), new Set());
    const expected = graph.node("p1").x + NODE_WIDTH / 2;
    expect(findMaxFamilyX(persons, new Set(), graph)).toBe(expected);
  });
});

describe("computeFriendY with distant used positions", () => {
  it("keeps the connected average when no used position is close", () => {
    const rels = new Map([["r1", makeRel("r1", RelationshipType.Friend, "f1", "p1")]]);
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "TB" });
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("p1", { width: NODE_WIDTH, height: NODE_HEIGHT, x: 100, y: 200 });
    expect(computeFriendY("f1", rels, g, [1000, -1000])).toBe(200);
  });
});

describe("computeCoupleColors with a shared couple", () => {
  it("gives siblings of the same couple one colour and counts the couple once", () => {
    const result = computeCoupleColors(
      new Map([
        ["c1", new Set(["a", "b"])],
        ["c2", new Set(["b", "a"])],
        ["c3", new Set(["x", "y"])],
      ]),
    );
    expect(result.childCoupleColor.get("c1")).toBe(result.childCoupleColor.get("c2"));
    expect(result.childCoupleColor.get("c3")).not.toBe(result.childCoupleColor.get("c1"));
    expect(result.useCoupleColors).toBe(true);
  });

  it("does not use couple colours for a single couple", () => {
    const result = computeCoupleColors(
      new Map([
        ["c1", new Set(["a", "b"])],
        ["c2", new Set(["a", "b"])],
      ]),
    );
    expect(result.useCoupleColors).toBe(false);
  });
});
