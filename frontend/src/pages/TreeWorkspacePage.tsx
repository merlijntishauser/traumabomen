import { useQueryClient } from "@tanstack/react-query";
import {
  applyNodeChanges,
  Background,
  type Connection,
  Controls,
  MiniMap,
  type OnConnect,
  type OnNodeDrag,
  type OnNodesChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useUpdateNodeInternals,
} from "@xyflow/react";
import { TreePine, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import "@xyflow/react/dist/style.css";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { CanvasSettingsContent } from "../components/tree/CanvasSettingsContent";
import { ContourDecoration } from "../components/tree/ContourDecoration";
import { NodeContextMenuHost } from "../components/tree/NodeContextMenu";
import { PatternFocusPanel } from "../components/tree/PatternFocusPanel";
import type { PersonDetailSection } from "../components/tree/PersonDetailPanel";
import { PersonNode } from "../components/tree/PersonNode";
import { ReflectionNudge } from "../components/tree/ReflectionNudge";
import { RelationshipDetailPanel } from "../components/tree/RelationshipDetailPanel";
import { RelationshipEdge } from "../components/tree/RelationshipEdge";
import { RelationshipPopover } from "../components/tree/RelationshipPopover";
import { RelationshipPrompt } from "../components/tree/RelationshipPrompt";
import SiblingGroupNode from "../components/tree/SiblingGroupNode";
import { SiblingGroupPanel } from "../components/tree/SiblingGroupPanel";
import { TreeLoadError } from "../components/tree/TreeLoadError";
import { TreeToolbar } from "../components/tree/TreeToolbar";
import { WorkspaceRail } from "../components/tree/WorkspaceRail";
import { WorkspacePanelHost } from "../components/WorkspacePanelHost";
import { useCanvasSettings } from "../hooks/useCanvasSettings";
import { useExportTree } from "../hooks/useExportTree";
import { CREATE_NEW } from "../hooks/useLifelineEditing";
import { useLinkedEntityPanelHandlers } from "../hooks/useLinkedEntityPanelHandlers";
import { usePatternFocus } from "../hooks/usePatternFocus";
import type { PositionSnapshot } from "../hooks/usePositionHistory";
import { usePositionHistory } from "../hooks/usePositionHistory";
import { usePromoteMember } from "../hooks/usePromoteMember";
import { useSelectedPersonEntities } from "../hooks/useSelectedPersonEntities";
import { useTreeAccess } from "../hooks/useTreeAccess";
import type { DecryptedPerson } from "../hooks/useTreeData";
import { treeQueryKeys, useTreeData } from "../hooks/useTreeData";
import { useTreeId } from "../hooks/useTreeId";
import type {
  PersonNodeType,
  RelationshipEdgeType,
  SiblingGroupNodeType,
} from "../hooks/useTreeLayout";
import { filterEdgesByVisibility, useTreeLayout } from "../hooks/useTreeLayout";
import { linkedEntityHandlers, useTreeMutations } from "../hooks/useTreeMutations";
import { useWorkspacePanels } from "../hooks/useWorkspacePanels";
import {
  buildSiblingParentInheritance,
  collectBiologicalParentIds,
} from "../lib/parentInheritance";
import { buildRelatedPersonPlan, type RelatedPersonKind } from "../lib/relatedPersonPlan";
import { expandSiblingGroupConnection, siblingGroupIdFromNodeId } from "../lib/siblingGroupConnect";
import { filterByPerson } from "../lib/treeEntities";
import type { Person, RelationshipData, SiblingGroupMember } from "../types/domain";
import { RelationshipType } from "../types/domain";
import "../components/tree/TreeCanvas.css";
import { workspaceNavOptions } from "../lib/workspaceNavState";

const nodeTypes = { person: PersonNode, siblingGroup: SiblingGroupNode };
const edgeTypes = { relationship: RelationshipEdge };

const NODE_W = 180;
const NODE_H = 80;
const PLACEMENT_STEP = 40;

// Pre-built ring offsets for finding free positions (rings 1-8 around origin)
const RING_OFFSETS: { dx: number; dy: number }[] = [];
for (let r = 1; r <= 8; r++) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      if (Math.abs(dx) === r || Math.abs(dy) === r) {
        RING_OFFSETS.push({ dx, dy });
      }
    }
  }
}

function hasOverlap(
  px: number,
  py: number,
  occupied: { position: { x: number; y: number } }[],
): boolean {
  return occupied.some(
    (n) =>
      px < n.position.x + NODE_W &&
      px + NODE_W > n.position.x &&
      py < n.position.y + NODE_H &&
      py + NODE_H > n.position.y,
  );
}

function findFreePosition(
  center: { x: number; y: number },
  occupied: { position: { x: number; y: number } }[],
): { x: number; y: number } {
  const origin = { x: center.x - NODE_W / 2, y: center.y - NODE_H / 2 };
  if (!hasOverlap(origin.x, origin.y, occupied)) return origin;

  for (const { dx, dy } of RING_OFFSETS) {
    const cx = origin.x + dx * PLACEMENT_STEP;
    const cy = origin.y + dy * PLACEMENT_STEP;
    if (!hasOverlap(cx, cy, occupied)) return { x: cx, y: cy };
  }

  return origin;
}

/* -- Canvas interaction state ---------------------------------------------- */

interface NodeMenuState {
  nodeId: string;
  x: number;
  y: number;
}

interface CanvasInteractionState {
  selectedEdgeId: string | null;
  pendingConnection: Connection | null;
  relationshipPromptPersonId: string | null;
  initialEntityId: string | null;
  openSiblingGroupId: string | null;
  nodeMenu: NodeMenuState | null;
  animatingLayout: boolean;
}

type CanvasInteractionAction =
  | { type: "SELECT_EDGE"; id: string | null }
  | { type: "SET_PENDING_CONNECTION"; connection: Connection | null }
  | { type: "SWAP_PENDING_CONNECTION" }
  | { type: "SET_RELATIONSHIP_PROMPT"; personId: string | null }
  | { type: "SET_INITIAL_ENTITY"; id: string | null }
  | { type: "SET_OPEN_SIBLING_GROUP"; id: string | null }
  | { type: "OPEN_NODE_MENU"; menu: NodeMenuState }
  | { type: "CLOSE_NODE_MENU" }
  | { type: "SET_ANIMATING_LAYOUT"; value: boolean }
  | { type: "DISMISS_ALL" }
  | { type: "NODE_CLICKED"; entityId: string | null };

const canvasInteractionInitialState: CanvasInteractionState = {
  selectedEdgeId: null,
  pendingConnection: null,
  relationshipPromptPersonId: null,
  initialEntityId: null,
  openSiblingGroupId: null,
  nodeMenu: null,
  animatingLayout: false,
};

function canvasInteractionReducer(
  state: CanvasInteractionState,
  action: CanvasInteractionAction,
): CanvasInteractionState {
  switch (action.type) {
    case "SELECT_EDGE":
      return { ...state, selectedEdgeId: action.id };
    case "SET_PENDING_CONNECTION":
      return { ...state, pendingConnection: action.connection };
    case "SWAP_PENDING_CONNECTION":
      if (!state.pendingConnection) return state;
      return {
        ...state,
        pendingConnection: {
          ...state.pendingConnection,
          source: state.pendingConnection.target,
          target: state.pendingConnection.source,
        },
      };
    case "SET_RELATIONSHIP_PROMPT":
      return { ...state, relationshipPromptPersonId: action.personId };
    case "SET_INITIAL_ENTITY":
      return { ...state, initialEntityId: action.id };
    case "SET_OPEN_SIBLING_GROUP":
      return { ...state, openSiblingGroupId: action.id };
    case "OPEN_NODE_MENU":
      return { ...state, nodeMenu: action.menu };
    case "CLOSE_NODE_MENU":
      return { ...state, nodeMenu: null };
    case "SET_ANIMATING_LAYOUT":
      return { ...state, animatingLayout: action.value };
    case "DISMISS_ALL":
      return {
        ...state,
        selectedEdgeId: null,
        pendingConnection: null,
        relationshipPromptPersonId: null,
        openSiblingGroupId: null,
        nodeMenu: null,
      };
    case "NODE_CLICKED":
      return {
        ...state,
        selectedEdgeId: null,
        initialEntityId: action.entityId,
      };
  }
}

/* -- Sub-components -------------------------------------------------------- */

/** An empty canvas; for a tree shared with the user, without the invitation to add someone. */
function EmptyCanvasState({ onAddPerson }: { onAddPerson?: () => void }) {
  const { t } = useTranslation();
  if (!onAddPerson) {
    return (
      <div className="tree-canvas-empty">
        <TreePine size={32} strokeWidth={1.5} color="var(--color-text-muted)" />
        <p className="tree-canvas-empty__hint">{t("share.emptyTree")}</p>
      </div>
    );
  }
  return (
    <div className="tree-canvas-empty">
      <TreePine size={32} strokeWidth={1.5} color="var(--color-text-muted)" />
      <h2 className="tree-canvas-empty__title">{t("tree.canvasEmpty")}</h2>
      <p className="tree-canvas-empty__hint">{t("tree.canvasEmptyHint")}</p>
      <button type="button" className="tree-canvas-empty__btn" onClick={onAddPerson}>
        <UserPlus size={16} />
        {t("tree.addPerson")}
      </button>
    </div>
  );
}

/* -- Extracted hooks -------------------------------------------------------- */

type AnyNodeType = PersonNodeType | SiblingGroupNodeType;

function useCanvasNodes(
  layoutNodes: AnyNodeType[],
  edgeCount: number,
  fitView: ReturnType<typeof useReactFlow>["fitView"],
) {
  const [nodes, setNodes] = useState<AnyNodeType[]>([]);
  const prevNodeIdsRef = useRef("");
  const prevEdgeCountRef = useRef(0);
  const prevNodeCountRef = useRef(0);
  const layoutRevisionRef = useRef(0);
  const prevLayoutRevisionRef = useRef(0);
  const prevLayoutNodesRef = useRef<AnyNodeType[] | null>(null);

  // Reconcile React Flow nodes with the latest layout during render rather than
  // in a useEffect (which would commit a stale frame first). When the structure
  // changes we adopt the fresh layout positions; otherwise we keep the user's
  // drag positions and only refresh node data. Runs whenever the layout input
  // reference or the edge count changes, then converges on the next render.
  if (prevLayoutNodesRef.current !== layoutNodes || edgeCount !== prevEdgeCountRef.current) {
    const currentIds = layoutNodes
      .map((n) => n.id)
      .sort()
      .join(",");
    const nodesChanged = currentIds !== prevNodeIdsRef.current;
    const edgesChanged = edgeCount !== prevEdgeCountRef.current;
    const layoutRevisionChanged = layoutRevisionRef.current !== prevLayoutRevisionRef.current;
    const structureChanged = nodesChanged || edgesChanged || layoutRevisionChanged;
    prevNodeIdsRef.current = currentIds;
    prevEdgeCountRef.current = edgeCount;
    prevLayoutRevisionRef.current = layoutRevisionRef.current;
    prevLayoutNodesRef.current = layoutNodes;

    setNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n]));
      return layoutNodes.map((n) => {
        const existing = prevMap.get(n.id);
        if (!existing) return n;
        if (structureChanged) {
          return { ...n, measured: existing.measured };
        }
        return { ...n, position: existing.position, measured: existing.measured };
      });
    });
  }

  const onNodesChange: OnNodesChange<AnyNodeType> = useCallback((changes) => {
    setNodes((nds) => applyNodeChanges(changes, nds));
  }, []);

  // A structural change can hand React Flow a node object that has no
  // `measured` size yet (a node that mounted moments ago, rebuilt before its
  // first measurement reached state). React Flow then drops that node's handle
  // bounds, and since the DOM size never changes again nothing re-measures
  // them: the node shows, but every edge to it silently fails to render (seen
  // after "Add sibling" when the relationship refetch lands mid-measure).
  // After each structural change, ask React Flow to re-measure once the
  // browser has painted, which restores the handle bounds.
  const updateNodeInternals = useUpdateNodeInternals();
  // Keyed on structure (node ids and edge count), not on every layout pass,
  // so selecting a node does not re-measure a large tree.
  const structureKey = `${edgeCount}|${layoutNodes
    .map((n) => n.id)
    .sort()
    .join(",")}`;
  useEffect(() => {
    const ids = structureKey.slice(structureKey.indexOf("|") + 1);
    if (!ids) return;
    const frame = requestAnimationFrame(() => updateNodeInternals(ids.split(",")));
    return () => cancelAnimationFrame(frame);
  }, [structureKey, updateNodeInternals]);

  useEffect(() => {
    if (layoutNodes.length > 0 && layoutNodes.length !== prevNodeCountRef.current) {
      prevNodeCountRef.current = layoutNodes.length;
      const timer = setTimeout(() => fitView({ padding: 0.2 }), 50);
      return () => clearTimeout(timer);
    }
  }, [layoutNodes.length, fitView]);

  return { nodes, onNodesChange, layoutRevisionRef };
}

function useCanvasActions(opts: {
  treeId: string;
  persons: Map<string, DecryptedPerson>;
  relationships: ReturnType<typeof useTreeData>["relationships"];
  siblingGroups: ReturnType<typeof useTreeData>["siblingGroups"];
  mutations: ReturnType<typeof useTreeMutations>;
  nodes: AnyNodeType[];
  layoutRevisionRef: React.MutableRefObject<number>;
  canvasSettings: ReturnType<typeof useCanvasSettings>["settings"];
  dispatchCanvas: React.Dispatch<CanvasInteractionAction>;
  setSelectedPersonId: (id: string | null) => void;
  panels: {
    setPatternPanelOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
    setInitialSection: (section: PersonDetailSection) => void;
  };
  screenToFlowPosition: ReturnType<typeof useReactFlow>["screenToFlowPosition"];
  pushPositionSnapshot: (snapshot: PositionSnapshot) => void;
  popPositionSnapshot: () => PositionSnapshot | undefined;
  readOnly: boolean;
}) {
  const {
    treeId,
    persons,
    relationships,
    siblingGroups,
    mutations,
    nodes,
    layoutRevisionRef,
    canvasSettings,
    dispatchCanvas,
    setSelectedPersonId,
    panels,
    screenToFlowPosition,
    pushPositionSnapshot,
    popPositionSnapshot,
    readOnly,
  } = opts;
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const siblingGroupHandlers = useMemo(
    () => linkedEntityHandlers(mutations.siblingGroups),
    [mutations.siblingGroups],
  );

  const promoteMember = usePromoteMember(treeId);

  const handleNodeDragStart = useCallback<OnNodeDrag<AnyNodeType>>(
    (_, node) => {
      if (node.type === "siblingGroup") return;
      const person = persons.get(node.id);
      if (!person) return;
      const snapshot: PositionSnapshot = new Map([[node.id, person.position]]);
      pushPositionSnapshot(snapshot);
    },
    [persons, pushPositionSnapshot],
  );

  const handleNodeDragStop = useCallback<OnNodeDrag<AnyNodeType>>(
    (_, node) => {
      const position = { x: node.position.x, y: node.position.y };

      if (node.type === "siblingGroup") {
        const groupId = node.id.replace("sibling-group-", "");
        const group = siblingGroups.get(groupId);
        if (!group) return;
        siblingGroupHandlers.save(groupId, { members: group.members, position }, group.person_ids);
        return;
      }

      const person = persons.get(node.id);
      if (!person) return;

      queryClient.setQueryData(
        treeQueryKeys.persons(treeId),
        (old: Map<string, DecryptedPerson> | undefined) => {
          if (!old) return old;
          const next = new Map(old);
          next.set(node.id, { ...person, position });
          return next;
        },
      );

      const { id, ...data } = person;
      mutations.updatePerson.mutate({ personId: id, data: { ...data, position } });
    },
    [persons, siblingGroups, siblingGroupHandlers, queryClient, treeId, mutations.updatePerson],
  );

  function handleAddPerson() {
    const panelWidth = 400;
    const visibleCenterX = (window.innerWidth - panelWidth) / 2;
    const visibleCenterY = window.innerHeight / 2;
    const flowPos = screenToFlowPosition({ x: visibleCenterX, y: visibleCenterY });
    const position = findFreePosition(flowPos, nodes);

    const newPerson: Person = {
      name: t("person.newPerson"),
      birth_year: null,
      birth_month: null,
      birth_day: null,
      death_year: null,
      death_month: null,
      death_day: null,
      cause_of_death: null,
      gender: "",
      is_adopted: false,
      notes: null,
      position,
    };
    mutations.createPerson.mutate(newPerson, {
      onSuccess: (response) => {
        setSelectedPersonId(response.id);
        // A new person opens on their details so they can be named straight away.
        panels.setInitialSection("person");
        panels.setPatternPanelOpen(false);
        if (canvasSettings.promptRelationship && persons.size > 0) {
          dispatchCanvas({ type: "SET_RELATIONSHIP_PROMPT", personId: response.id });
        }
      },
    });
  }

  // Right-click "add related person": create a pre-linked New person next to
  // the source, then open it so the name field is ready. Sibling inherits the
  // source's biological parents (matching the add-sibling flow).
  async function handleAddRelatedPerson(sourceId: string, kind: RelatedPersonKind) {
    const source = persons.get(sourceId);
    if (!source) return;

    const sharedParentIds =
      kind === "sibling" ? collectBiologicalParentIds(relationships, sourceId) : [];
    const base = source.position ?? screenToFlowPosition({ x: window.innerWidth / 2, y: 240 });

    const newPerson: Person = {
      name: t("person.newPerson"),
      birth_year: null,
      birth_month: null,
      birth_day: null,
      death_year: null,
      death_month: null,
      death_day: null,
      cause_of_death: null,
      gender: "",
      is_adopted: false,
      notes: null,
      position: base,
    };

    try {
      const created = await mutations.createPerson.mutateAsync(newPerson);
      const plan = buildRelatedPersonPlan(
        kind,
        sourceId,
        created.id,
        sharedParentIds,
        new Date().getFullYear(),
      );
      const position = findFreePosition(
        { x: base.x + plan.offset.dx, y: base.y + plan.offset.dy },
        nodes,
      );
      // Persist the offset placement (create used the source position as a seed).
      mutations.updatePerson.mutate({
        personId: created.id,
        data: { ...newPerson, position },
      });
      if (plan.relationships.length > 0) {
        await mutations.bulkCreateRelationships.mutateAsync(plan.relationships);
      }
      setSelectedPersonId(created.id);
      panels.setInitialSection("person");
      panels.setPatternPanelOpen(false);
    } catch {
      // Mutation errors surface through the mutation's own error handling; the
      // partially-created person (if any) can be finished from its panel.
    }
  }

  const applyPositions = useCallback(
    (positionMap: PositionSnapshot) => {
      layoutRevisionRef.current += 1;

      dispatchCanvas({ type: "SET_ANIMATING_LAYOUT", value: true });
      setTimeout(() => dispatchCanvas({ type: "SET_ANIMATING_LAYOUT", value: false }), 350);

      queryClient.setQueryData(
        treeQueryKeys.persons(treeId),
        (old: Map<string, DecryptedPerson> | undefined) => {
          if (!old) return old;
          const next = new Map(old);
          for (const [personId, position] of positionMap) {
            const person = next.get(personId);
            if (!person) continue;
            if (position) {
              next.set(personId, { ...person, position });
            } else {
              const rest = { ...person };
              delete rest.position;
              next.set(personId, rest as DecryptedPerson);
            }
          }
          return next;
        },
      );

      const batch: { personId: string; data: Person }[] = [];
      for (const [personId, position] of positionMap) {
        const person = persons.get(personId);
        if (!person) continue;
        const { id, ...data } = person;
        delete data.position;
        batch.push({ personId: id, data: position ? { ...data, position } : data });
      }
      if (batch.length > 0) {
        mutations.batchUpdatePersons.mutate(batch);
      }
    },
    [queryClient, treeId, persons, mutations.batchUpdatePersons, layoutRevisionRef, dispatchCanvas],
  );

  function handleAutoLayout() {
    const pinnedPersons = Array.from(persons.values()).filter((p) => p.position);
    if (pinnedPersons.length === 0) return;

    const snapshot: PositionSnapshot = new Map();
    for (const p of persons.values()) {
      snapshot.set(p.id, p.position);
    }
    pushPositionSnapshot(snapshot);

    const clearMap: PositionSnapshot = new Map(pinnedPersons.map((p) => [p.id, undefined]));
    applyPositions(clearMap);
  }

  const handleUndo = useCallback(() => {
    const snapshot = popPositionSnapshot();
    if (!snapshot) return;
    applyPositions(snapshot);
  }, [popPositionSnapshot, applyPositions]);

  // Keep the latest handleAddPerson in a ref so the global key listener can call
  // it without re-subscribing on every render (handleAddPerson is not memoized).
  const handleAddPersonRef = useRef(handleAddPerson);
  handleAddPersonRef.current = handleAddPerson;

  useEffect(() => {
    // Both shortcuts change the tree; a shared tree is read-only.
    if (readOnly) return;
    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      const isInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        if (isInput) return;
        e.preventDefault();
        handleUndo();
      }

      if (e.key === "n" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (isInput) return;
        e.preventDefault();
        handleAddPersonRef.current();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleUndo, readOnly]);

  const selectedPersonSiblingGroup = useCallback(
    (selectedPersonId: string | null) => {
      if (!selectedPersonId) return null;
      const groups = filterByPerson(siblingGroups, selectedPersonId);
      return groups.length > 0 ? groups[0] : null;
    },
    [siblingGroups],
  );

  function handleCreateSiblingGroup(selectedPersonId: string | null) {
    if (!selectedPersonId) return;
    mutations.siblingGroups.create.mutate(
      { personIds: [selectedPersonId], data: { members: [] } },
      {
        onSuccess: (response) => {
          dispatchCanvas({
            type: "SET_OPEN_SIBLING_GROUP",
            id: (response as { id: string }).id,
          });
        },
      },
    );
  }

  function handleSaveSiblingGroup(
    groupId: string,
    members: SiblingGroupMember[],
    personIds: string[],
  ): Promise<unknown> {
    const group = siblingGroups.get(groupId);
    // Autosave keeps the panel open; the whisper reports the outcome.
    return siblingGroupHandlers.save(groupId, { members, position: group?.position }, personIds);
  }

  function handleDeleteSiblingGroup(groupId: string) {
    siblingGroupHandlers.remove(groupId);
    dispatchCanvas({ type: "SET_OPEN_SIBLING_GROUP", id: null });
  }

  function handlePromoteMember(groupId: string, memberIndex: number) {
    const group = siblingGroups.get(groupId);
    if (!group) return;
    promoteMember.mutate(
      { group, memberIndex, relationships },
      {
        onSuccess: () => dispatchCanvas({ type: "SET_OPEN_SIBLING_GROUP", id: null }),
      },
    );
  }

  function handleSaveRelationship(relationshipId: string, data: RelationshipData) {
    // Returns the promise so autosaving inspectors can report the outcome.
    return mutations.updateRelationship.mutateAsync({ relationshipId, data });
  }

  function handleDeleteRelationship(relationshipId: string) {
    mutations.deleteRelationship.mutate(relationshipId, {
      onSuccess: () => dispatchCanvas({ type: "SELECT_EDGE", id: null }),
    });
  }

  return {
    handleNodeDragStart,
    handleNodeDragStop,
    handleAddPerson,
    handleAddRelatedPerson,
    handleAutoLayout,
    handleUndo,
    applyPositions,
    selectedPersonSiblingGroup,
    handleCreateSiblingGroup,
    handleSaveSiblingGroup,
    handleDeleteSiblingGroup,
    handlePromoteMember,
    handleSaveRelationship,
    handleDeleteRelationship,
    hasPinnedNodes: Array.from(persons.values()).some((p) => p.position),
  };
}

function CanvasContent({
  animatingLayout,
  nodes,
  edges,
  onNodesChange,
  onNodeClick,
  onNodeContextMenu,
  onNodeDragStart,
  onNodeDragStop,
  onPaneClick,
  onEdgeClick,
  onConnect,
  canvasSettings,
  focused,
  showReflectionPrompts,
  journalPanelOpen,
  personsSize,
  onAddPerson,
  openJournal,
  isLoading,
  readOnly,
}: {
  animatingLayout: boolean;
  nodes: AnyNodeType[];
  edges: RelationshipEdgeType[];
  onNodesChange: OnNodesChange<AnyNodeType>;
  onNodeClick: (event: React.MouseEvent, node: AnyNodeType) => void;
  onNodeContextMenu: (event: React.MouseEvent, node: AnyNodeType) => void;
  onNodeDragStart: OnNodeDrag<AnyNodeType>;
  onNodeDragStop: OnNodeDrag<AnyNodeType>;
  onPaneClick: () => void;
  onEdgeClick: (event: React.MouseEvent, edge: RelationshipEdgeType) => void;
  onConnect: OnConnect;
  canvasSettings: ReturnType<typeof useCanvasSettings>["settings"];
  focused: boolean;
  showReflectionPrompts: boolean;
  journalPanelOpen: boolean;
  personsSize: number;
  onAddPerson: () => void;
  openJournal: (prompt: string) => void;
  isLoading: boolean;
  /** A tree shared with the user: nothing on the canvas moves, connects or opens a menu. */
  readOnly: boolean;
}) {
  const flowClassName =
    [animatingLayout && "layout-animating", focused && "tree-canvas--focused"]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <>
      <ReactFlow
        className={flowClassName}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={onNodeClick}
        onNodeContextMenu={readOnly ? undefined : onNodeContextMenu}
        onNodeDragStart={readOnly ? undefined : onNodeDragStart}
        onNodeDragStop={readOnly ? undefined : onNodeDragStop}
        onPaneClick={onPaneClick}
        onEdgeClick={onEdgeClick}
        onConnect={readOnly ? undefined : onConnect}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        snapToGrid={canvasSettings.snapToGrid}
        snapGrid={[20, 20]}
        nodeDragThreshold={5}
        fitView
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        {canvasSettings.showGrid && <Background gap={20} />}
        {canvasSettings.showMinimap && <MiniMap />}
        <Controls showInteractive={false} />
      </ReactFlow>
      {showReflectionPrompts && !readOnly && !journalPanelOpen && personsSize > 0 && (
        <ReflectionNudge onOpenJournal={(prompt) => openJournal(prompt)} />
      )}
      {!isLoading && personsSize === 0 && (
        <EmptyCanvasState onAddPerson={readOnly ? undefined : onAddPerson} />
      )}
    </>
  );
}

function RelationshipPromptOverlay({
  personId,
  selectedPersonId,
  selectedEdgeId,
  persons,
  relationships,
  mutations,
  dispatchCanvas,
}: {
  personId: string;
  selectedPersonId: string | null;
  selectedEdgeId: string | null;
  persons: Map<string, DecryptedPerson>;
  relationships: ReturnType<typeof useTreeData>["relationships"];
  mutations: ReturnType<typeof useTreeMutations>;
  dispatchCanvas: React.Dispatch<CanvasInteractionAction>;
}) {
  const person = persons.get(personId);
  if (selectedPersonId || selectedEdgeId || !person) return null;
  return (
    <RelationshipPrompt
      person={person}
      allPersons={persons}
      onCreateRelationship={(sourceId, targetId, type) => {
        // When adding a freshly-created person as a biological sibling of an
        // existing person, clone the existing sibling's biological parents so
        // the new person is attached to the same parents. The existing
        // sibling's family is left untouched.
        const newPersonId = person.id;
        const existingSiblingId = sourceId === newPersonId ? targetId : sourceId;
        const followupEdges = buildSiblingParentInheritance(
          type,
          newPersonId,
          existingSiblingId,
          relationships,
        );

        const finalize = () => dispatchCanvas({ type: "SET_RELATIONSHIP_PROMPT", personId: null });

        mutations.createRelationship.mutate(
          {
            sourcePersonId: sourceId,
            targetPersonId: targetId,
            data: { type, periods: [], active_period: null },
          },
          {
            onSuccess: () => {
              if (followupEdges.length === 0) {
                finalize();
                return;
              }
              let pending = followupEdges.length;
              const settle = () => {
                pending -= 1;
                if (pending === 0) finalize();
              };
              for (const edge of followupEdges) {
                mutations.createRelationship.mutate(
                  {
                    sourcePersonId: edge.sourcePersonId,
                    targetPersonId: edge.targetPersonId,
                    data: {
                      type: RelationshipType.BiologicalParent,
                      periods: [],
                      active_period: null,
                    },
                  },
                  { onSuccess: settle, onError: settle },
                );
              }
            },
          },
        );
      }}
      onDismiss={() => dispatchCanvas({ type: "SET_RELATIONSHIP_PROMPT", personId: null })}
    />
  );
}

function useCanvasEventHandlers(opts: {
  selectedPersonId: string | null;
  setSelectedPersonId: (id: string | null) => void;
  panels: {
    setPatternPanelOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
    setJournalPanelOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
    setInitialSection: (section: PersonDetailSection) => void;
  };
  dispatchCanvas: React.Dispatch<CanvasInteractionAction>;
  canvasState: CanvasInteractionState;
  relationships: Map<string, { source_person_id: string; target_person_id: string }>;
  siblingGroups: ReturnType<typeof useTreeData>["siblingGroups"];
  mutations: ReturnType<typeof useTreeMutations>;
}) {
  const {
    selectedPersonId,
    setSelectedPersonId,
    panels,
    dispatchCanvas,
    canvasState,
    relationships,
    siblingGroups,
    mutations,
  } = opts;

  const dismissAll = useCallback(() => {
    setSelectedPersonId(null);
    dispatchCanvas({ type: "DISMISS_ALL" });
    panels.setPatternPanelOpen(false);
    panels.setJournalPanelOpen(false);
  }, [setSelectedPersonId, panels, dispatchCanvas]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // A menu or picker that handled this Escape itself marks it handled;
      // closing everything as well would take the person page down with it.
      if (e.key === "Escape" && !e.defaultPrevented) {
        dismissAll();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [dismissAll]);

  // Clear the relationship prompt during render when the selection moves to a
  // different person, instead of reacting a frame later from an effect.
  const prevSelectedForPromptRef = useRef(selectedPersonId);
  const prevPromptIdRef = useRef(canvasState.relationshipPromptPersonId);
  if (
    prevSelectedForPromptRef.current !== selectedPersonId ||
    prevPromptIdRef.current !== canvasState.relationshipPromptPersonId
  ) {
    prevSelectedForPromptRef.current = selectedPersonId;
    prevPromptIdRef.current = canvasState.relationshipPromptPersonId;
    if (
      canvasState.relationshipPromptPersonId &&
      selectedPersonId &&
      selectedPersonId !== canvasState.relationshipPromptPersonId
    ) {
      dispatchCanvas({ type: "SET_RELATIONSHIP_PROMPT", personId: null });
    }
  }

  const onNodeClick = useCallback(
    (event: React.MouseEvent, node: AnyNodeType) => {
      if (node.type === "siblingGroup") {
        dispatchCanvas({
          type: "SET_OPEN_SIBLING_GROUP",
          id: node.id.replace("sibling-group-", ""),
        });
        return;
      }

      const badge = (event.target as HTMLElement).closest(
        "[data-badge-type]",
      ) as HTMLElement | null;
      setSelectedPersonId(node.id);
      panels.setPatternPanelOpen(false);
      if (badge) {
        panels.setInitialSection(badge.dataset.badgeType as PersonDetailSection);
        dispatchCanvas({ type: "NODE_CLICKED", entityId: badge.dataset.badgeId! });
      } else {
        panels.setInitialSection(null);
        dispatchCanvas({ type: "NODE_CLICKED", entityId: null });
      }
    },
    [setSelectedPersonId, panels, dispatchCanvas],
  );

  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: AnyNodeType) => {
      // Person nodes only; the sibling-group pill falls through to default.
      if (node.type === "siblingGroup") return;
      event.preventDefault();
      dispatchCanvas({
        type: "OPEN_NODE_MENU",
        menu: { nodeId: node.id, x: event.clientX, y: event.clientY },
      });
    },
    [dispatchCanvas],
  );

  const onPaneClick = useCallback(() => {
    setSelectedPersonId(null);
    dispatchCanvas({ type: "SELECT_EDGE", id: null });
    dispatchCanvas({ type: "CLOSE_NODE_MENU" });
  }, [setSelectedPersonId, dispatchCanvas]);

  const onEdgeClick = useCallback(
    (_: React.MouseEvent, edge: RelationshipEdgeType) => {
      dispatchCanvas({ type: "SELECT_EDGE", id: edge.id });
      setSelectedPersonId(null);
    },
    [setSelectedPersonId, dispatchCanvas],
  );

  const onConnect: OnConnect = useCallback(
    (connection) => {
      if (connection.source === connection.target) return;
      // A connection cannot run between two sibling-group pills.
      if (
        siblingGroupIdFromNodeId(connection.source) &&
        siblingGroupIdFromNodeId(connection.target)
      ) {
        return;
      }
      for (const rel of relationships.values()) {
        if (
          (rel.source_person_id === connection.source &&
            rel.target_person_id === connection.target) ||
          (rel.source_person_id === connection.target && rel.target_person_id === connection.source)
        ) {
          return;
        }
      }
      dispatchCanvas({ type: "SET_PENDING_CONNECTION", connection });
    },
    [relationships, dispatchCanvas],
  );

  const handleCreateRelationship = useCallback(
    (type: RelationshipType) => {
      const pending = canvasState.pendingConnection;
      if (!pending?.source || !pending?.target) return;
      const data: RelationshipData = { type, periods: [], active_period: null };
      const close = () => dispatchCanvas({ type: "SET_PENDING_CONNECTION", connection: null });

      // When one endpoint is a sibling-group pill, link every in-tree sibling to
      // the other person in one atomic call.
      const groupId =
        siblingGroupIdFromNodeId(pending.source) ?? siblingGroupIdFromNodeId(pending.target);
      if (groupId) {
        const group = siblingGroups.get(groupId);
        const pairs = group
          ? expandSiblingGroupConnection(pending.source, pending.target, group, relationships)
          : [];
        if (pairs.length === 0) {
          close();
          return;
        }
        mutations.bulkCreateRelationships.mutate(
          pairs.map((p) => ({ ...p, data })),
          { onSuccess: close },
        );
        return;
      }

      mutations.createRelationship.mutate(
        { sourcePersonId: pending.source, targetPersonId: pending.target, data },
        { onSuccess: close },
      );
    },
    [
      canvasState.pendingConnection,
      siblingGroups,
      relationships,
      mutations.createRelationship,
      mutations.bulkCreateRelationships,
      dispatchCanvas,
    ],
  );

  return {
    onNodeClick,
    onNodeContextMenu,
    onPaneClick,
    onEdgeClick,
    onConnect,
    handleCreateRelationship,
  };
}

/* -- Pattern focus -------------------------------------------------------- */

/* -- Main inner component -------------------------------------------------- */

function TreeWorkspaceInner() {
  const treeId = useTreeId();
  const { t } = useTranslation();
  const { readOnly } = useTreeAccess(treeId!);
  const { fitView, screenToFlowPosition } = useReactFlow();
  const { openPatternId, ...panelOptions } = workspaceNavOptions(useLocation().state);
  const panels = useWorkspacePanels(panelOptions);
  const { selectedPersonId, setSelectedPersonId } = panels;
  const [canvasState, dispatchCanvas] = useReducer(
    canvasInteractionReducer,
    canvasInteractionInitialState,
  );

  const treeData = useTreeData(treeId!);
  const {
    treeName,
    persons,
    relationships,
    events,
    lifeEvents,
    turningPoints,
    classifications,
    patterns,
    siblingGroups,
    isLoading,
    error,
  } = treeData;
  const mutations = useTreeMutations(treeId!);
  const { settings: canvasSettings, update: updateCanvasSettings } = useCanvasSettings();
  const { canUndo, push: pushPositionSnapshot, pop: popPositionSnapshot } = usePositionHistory();
  const { exportEncrypted, exportPlaintext } = useExportTree(treeId!, treeData);

  const canvasViewTab = useMemo(
    () => ({
      label: t("settings.canvas"),
      content: (
        <CanvasSettingsContent
          settings={canvasSettings}
          onUpdate={updateCanvasSettings}
          onExportEncrypted={readOnly ? undefined : exportEncrypted}
          onExportPlaintext={readOnly ? undefined : exportPlaintext}
        />
      ),
    }),
    [t, canvasSettings, updateCanvasSettings, exportEncrypted, exportPlaintext, readOnly],
  );

  const layoutSettings = useMemo(
    () => ({
      edgeStyle: canvasSettings.edgeStyle,
      showMarkers: canvasSettings.showMarkers,
    }),
    [canvasSettings.edgeStyle, canvasSettings.showMarkers],
  );

  const { nodes: layoutNodes, edges: allEdges } = useTreeLayout(
    persons,
    relationships,
    events,
    selectedPersonId,
    lifeEvents,
    layoutSettings,
    classifications,
    turningPoints,
    siblingGroups,
  );

  const edges = useMemo(
    () =>
      filterEdgesByVisibility(allEdges, {
        showParentEdges: canvasSettings.showParentEdges,
        showPartnerEdges: canvasSettings.showPartnerEdges,
        showSiblingEdges: canvasSettings.showSiblingEdges,
        showFriendEdges: canvasSettings.showFriendEdges,
      }),
    [
      allEdges,
      canvasSettings.showParentEdges,
      canvasSettings.showPartnerEdges,
      canvasSettings.showSiblingEdges,
      canvasSettings.showFriendEdges,
    ],
  );

  const { nodes, onNodesChange, layoutRevisionRef } = useCanvasNodes(
    layoutNodes,
    edges.length,
    fitView,
  );

  const {
    focusedPatternId,
    setFocusedPatternId,
    focusedPattern,
    focusColor,
    displayNodes,
    visiblePatternIds,
  } = usePatternFocus(patterns, nodes, openPatternId ?? null);

  const actions = useCanvasActions({
    treeId: treeId!,
    persons,
    relationships,
    siblingGroups,
    mutations,
    nodes,
    layoutRevisionRef,
    canvasSettings,
    dispatchCanvas,
    setSelectedPersonId,
    panels,
    screenToFlowPosition,
    pushPositionSnapshot,
    popPositionSnapshot,
    readOnly,
  });

  const canvasEvents = useCanvasEventHandlers({
    selectedPersonId,
    setSelectedPersonId,
    panels,
    dispatchCanvas,
    canvasState,
    relationships,
    siblingGroups,
    mutations,
  });

  // With autosave the panel stays open across saves; only deletion closes it.
  const handlers = useLinkedEntityPanelHandlers({
    mutations,
    selectedPersonId,
    onPersonDeleted: () => setSelectedPersonId(null),
  });

  // Single-select: toggling a pattern in the manage panel focuses it (or clears
  // focus if it was already the focused one).
  function handleTogglePatternVisibility(patternId: string) {
    setFocusedPatternId((prev) => (prev === patternId ? null : patternId));
  }

  const selectedEntities = useSelectedPersonEntities(
    selectedPersonId,
    relationships,
    events,
    lifeEvents,
    turningPoints,
    classifications,
  );

  const selectedPersonSibGroup = actions.selectedPersonSiblingGroup(selectedPersonId);

  if (error) {
    return (
      <div className="tree-workspace">
        <TreeToolbar
          treeId={treeId!}
          treeName={treeName}
          activeView="canvas"
          viewTab={canvasViewTab}
        />
        <TreeLoadError error={error} readOnly={readOnly} />
      </div>
    );
  }

  return (
    <div className="tree-workspace">
      <TreeToolbar
        treeId={treeId!}
        treeName={treeName}
        activeView="canvas"
        viewTab={canvasViewTab}
      />

      <div className="tree-workspace__body">
        <WorkspaceRail
          onAddPerson={actions.handleAddPerson}
          isAddingPerson={mutations.createPerson.isPending}
          onAutoLayout={actions.handleAutoLayout}
          hasLayout={actions.hasPinnedNodes}
          onUndo={actions.handleUndo}
          canUndo={canUndo}
          patterns={patterns}
          focusedPatternId={focusedPatternId}
          onFocusPattern={setFocusedPatternId}
          onManagePatterns={() => panels.openPatternPanel(false)}
          onCreatePattern={() => panels.openPatternPanel(true)}
          journalPanelOpen={panels.journalPanelOpen}
          onToggleJournal={() => panels.setJournalPanelOpen((v) => !v)}
          readOnly={readOnly}
        />
        <div className="tree-canvas-wrapper bg-gradient">
          {!canvasSettings.showGrid && <ContourDecoration />}
          {isLoading ? (
            <div style={{ padding: 20 }}>{t("common.loading")}</div>
          ) : (
            <CanvasContent
              animatingLayout={canvasState.animatingLayout}
              nodes={displayNodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onNodeClick={canvasEvents.onNodeClick}
              onNodeContextMenu={canvasEvents.onNodeContextMenu}
              onNodeDragStart={actions.handleNodeDragStart}
              onNodeDragStop={actions.handleNodeDragStop}
              onPaneClick={canvasEvents.onPaneClick}
              onEdgeClick={canvasEvents.onEdgeClick}
              onConnect={canvasEvents.onConnect}
              canvasSettings={canvasSettings}
              focused={!!focusedPattern}
              showReflectionPrompts={canvasSettings.showReflectionPrompts}
              journalPanelOpen={panels.journalPanelOpen}
              personsSize={persons.size}
              onAddPerson={actions.handleAddPerson}
              openJournal={(prompt) => panels.openJournal(prompt)}
              isLoading={isLoading}
              readOnly={readOnly}
            />
          )}

          {focusedPattern && focusColor && (
            <PatternFocusPanel
              pattern={focusedPattern}
              color={focusColor}
              entityMaps={{ events, lifeEvents, turningPoints, classifications, persons }}
              onEdit={readOnly ? undefined : () => panels.openPatternPanel(false)}
              onExit={() => setFocusedPatternId(null)}
            />
          )}

          <WorkspacePanelHost
            panels={panels}
            handlers={handlers}
            entities={selectedEntities}
            treeData={treeData}
            visiblePatternIds={visiblePatternIds}
            onTogglePatternVisibility={handleTogglePatternVisibility}
            initialExpandedPatternId={focusedPatternId ?? openPatternId}
            initialEntityId={canvasState.initialEntityId ?? undefined}
            showReflectionPrompts={canvasSettings.showReflectionPrompts}
            siblingGroup={selectedPersonSibGroup}
            onCreateSiblingGroup={() => actions.handleCreateSiblingGroup(selectedPersonId)}
            onOpenSiblingGroup={(groupId) =>
              dispatchCanvas({ type: "SET_OPEN_SIBLING_GROUP", id: groupId })
            }
            focusedPatternId={focusedPatternId}
            onFocusPattern={setFocusedPatternId}
            readOnly={readOnly}
          />

          <CanvasInspectors
            canvasState={canvasState}
            persons={persons}
            relationships={relationships}
            siblingGroups={siblingGroups}
            actions={actions}
            dispatchCanvas={dispatchCanvas}
            readOnly={readOnly}
          />
        </div>
      </div>

      <CanvasOverlays
        canvasState={canvasState}
        persons={persons}
        siblingGroups={siblingGroups}
        relationships={relationships}
        mutations={mutations}
        selectedPersonId={selectedPersonId}
        setSelectedPersonId={setSelectedPersonId}
        dispatchCanvas={dispatchCanvas}
        panels={panels}
        onCreateRelationship={canvasEvents.handleCreateRelationship}
        onAddRelated={actions.handleAddRelatedPerson}
        onDeletePerson={handlers.handleDeletePerson}
      />
    </div>
  );
}

/** The panels for what is selected on the canvas itself: a relationship line
 * or a sibling-group pill. */
function CanvasInspectors({
  canvasState,
  persons,
  relationships,
  siblingGroups,
  actions,
  dispatchCanvas,
  readOnly,
}: {
  canvasState: CanvasInteractionState;
  persons: Map<string, DecryptedPerson>;
  relationships: ReturnType<typeof useTreeData>["relationships"];
  siblingGroups: ReturnType<typeof useTreeData>["siblingGroups"];
  actions: ReturnType<typeof useCanvasActions>;
  dispatchCanvas: React.Dispatch<CanvasInteractionAction>;
  readOnly: boolean;
}) {
  const selectedRelationship = canvasState.selectedEdgeId
    ? (relationships.get(canvasState.selectedEdgeId) ?? null)
    : null;
  const openSiblingGroup = canvasState.openSiblingGroupId
    ? (siblingGroups.get(canvasState.openSiblingGroupId) ?? null)
    : null;

  return (
    <>
      {selectedRelationship && (
        <RelationshipDetailPanel
          relationship={selectedRelationship}
          allPersons={persons}
          onSaveRelationship={actions.handleSaveRelationship}
          onDeleteRelationship={actions.handleDeleteRelationship}
          onClose={() => dispatchCanvas({ type: "SELECT_EDGE", id: null })}
          readOnly={readOnly}
        />
      )}
      {openSiblingGroup && (
        <SiblingGroupPanel
          key={openSiblingGroup.id}
          group={openSiblingGroup}
          allPersons={persons}
          onSave={actions.handleSaveSiblingGroup}
          onDelete={actions.handleDeleteSiblingGroup}
          onPromote={actions.handlePromoteMember}
          onClose={() => dispatchCanvas({ type: "SET_OPEN_SIBLING_GROUP", id: null })}
          readOnly={readOnly}
        />
      )}
    </>
  );
}

/** The cursor/canvas-anchored overlays: relationship popover, node context
 * menu, and the after-add relationship prompt. */
function CanvasOverlays({
  canvasState,
  persons,
  siblingGroups,
  relationships,
  mutations,
  selectedPersonId,
  setSelectedPersonId,
  dispatchCanvas,
  panels,
  onCreateRelationship,
  onAddRelated,
  onDeletePerson,
}: {
  canvasState: CanvasInteractionState;
  persons: Map<string, DecryptedPerson>;
  siblingGroups: ReturnType<typeof useTreeData>["siblingGroups"];
  relationships: ReturnType<typeof useTreeData>["relationships"];
  mutations: ReturnType<typeof useTreeMutations>;
  selectedPersonId: string | null;
  setSelectedPersonId: (id: string | null) => void;
  dispatchCanvas: React.Dispatch<CanvasInteractionAction>;
  panels: ReturnType<typeof useWorkspacePanels>;
  onCreateRelationship: (type: RelationshipType) => void;
  onAddRelated: (personId: string, kind: RelatedPersonKind) => void;
  onDeletePerson: (personId: string) => void;
}) {
  return (
    <>
      {canvasState.pendingConnection && (
        <RelationshipPopover
          connection={canvasState.pendingConnection}
          persons={persons}
          siblingGroups={siblingGroups}
          onSelect={onCreateRelationship}
          onSwap={() => dispatchCanvas({ type: "SWAP_PENDING_CONNECTION" })}
          onClose={() => dispatchCanvas({ type: "SET_PENDING_CONNECTION", connection: null })}
        />
      )}

      <NodeContextMenuHost
        menu={canvasState.nodeMenu}
        hasPerson={(id) => persons.has(id)}
        selectPerson={setSelectedPersonId}
        openSection={panels.setInitialSection}
        markCreateNew={() => dispatchCanvas({ type: "SET_INITIAL_ENTITY", id: CREATE_NEW })}
        clearPatternPanel={() => panels.setPatternPanelOpen(false)}
        onAddRelated={onAddRelated}
        onDelete={onDeletePerson}
        onClose={() => dispatchCanvas({ type: "CLOSE_NODE_MENU" })}
      />

      {canvasState.relationshipPromptPersonId && (
        <RelationshipPromptOverlay
          personId={canvasState.relationshipPromptPersonId}
          selectedPersonId={selectedPersonId}
          selectedEdgeId={canvasState.selectedEdgeId}
          persons={persons}
          relationships={relationships}
          mutations={mutations}
          dispatchCanvas={dispatchCanvas}
        />
      )}
    </>
  );
}

export default function TreeWorkspacePage() {
  return (
    <ReactFlowProvider>
      <TreeWorkspaceInner />
    </ReactFlowProvider>
  );
}
