"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  MiniMap,
  useReactFlow,
  type Connection,
  type Edge as FlowEdge,
  type IsValidConnection,
  type NodeTypes,
  type OnConnectEnd,
  type OnSelectionChangeFunc,
  type Viewport,
  type XYPosition,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { NODE_META } from "@/components/nodes/meta";
import { RenderIf } from "@/components/shared/render-if";
import { upstreamEdges } from "@/lib/graph";
import { handleError } from "@/lib/handle-error";
import { routes } from "@/lib/routes";
import { getStorageItem, setStorageItem } from "@/lib/storage";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { CanvasActionsProvider, type CanvasActions } from "./canvas-actions";
import { CanvasShortcuts } from "./canvas-shortcuts";
import { FocusView } from "./focus-view";
import { GroupCard } from "./group-card";
import { NodeCard } from "./node-card";
import { useCanvasDrag } from "./use-canvas-drag";
import { useCanvasCommands } from "./use-canvas-commands";
import { useCanvasKeys } from "./use-canvas-keys";
import { useFlowNodes, type CanvasNode } from "./use-flow-nodes";
import { ZoomControls } from "./zoom-controls";

/*
 * A project's canvas: its nodes as cards where they were put, and the
 * connections between them. Everything comes from two live queries
 * (nodes.list, edges.list), so any change, from here or anywhere, shows
 * up on its own.
 */

const nodeTypes: NodeTypes = { card: NodeCard, group: GroupCard };

/** The types you add by hand. */
type NewNodeType = "chat" | "document";

export function ProjectCanvas({ projectId }: { projectId: Id<"projects"> }) {
  return (
    <ReactFlowProvider>
      <Canvas projectId={projectId} />
    </ReactFlowProvider>
  );
}

function Canvas({ projectId }: { projectId: Id<"projects"> }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const reduceMotion = useReducedMotion();
  const { fitView, screenToFlowPosition } = useReactFlow();
  const { data: nodes, isLoading } = useAuthedConvexQuery(api.nodes.list, { projectId });
  const { data: edges } = useAuthedConvexQuery(api.edges.list, { projectId });
  const { displayed, setFlowNodes, onNodesChange } = useFlowNodes(nodes);
  const createNode = useMutation(api.nodes.create);
  const connectNodes = useMutation(api.edges.connect);
  const resizeNode = useMutation(api.nodes.resize);
  const renameNode = useMutation(api.nodes.rename);
  const removeNodes = useMutation(api.nodes.remove);
  const createGroup = useMutation(api.groups.create);
  const ungroupNodes = useMutation(api.groups.ungroup);
  const setGroupLook = useMutation(api.groups.setLook);
  const [selectedIds, setSelectedIds] = useState<Id<"nodes">[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Where the pointer last was over the canvas, on screen: where C and D add a node.
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  // Whether the node in focus was opened from this canvas: then leaving
  // goes back in history, rather than adding another step to it.
  const focusedHereRef = useRef(false);

  // Zoom and pan per project, in this browser (they depend on screen
  // size). Without one, the canvas fits the screen.
  const viewportKey = `viewport:${projectId}`;
  const [savedViewport] = useState(() => getStorageItem<Viewport>(viewportKey));

  const actions = useMemo<CanvasActions>(
    () => ({
      focus: (nodeId) => {
        focusedHereRef.current = true;
        router.push(routes.focus(projectId, nodeId));
      },
      rename: (nodeId, title) => {
        renameNode({ nodeId, title }).catch((err) => handleError(err, "Failed to rename"));
      },
      resize: (nodeId, size, position) => {
        resizeNode({ nodeId, size, position }).catch((err) => handleError(err, "Failed to resize"));
      },
      remove: (nodeIds) => {
        removeNodes({ nodeIds }).catch((err) => handleError(err, "Failed to delete"));
      },
      setLook: (groupId, look) => {
        setGroupLook({ groupId, look }).catch((err) => handleError(err, "Couldn't change the group"));
      },
      ungroup: (groupId) => {
        ungroupNodes({ groupId }).catch((err) => handleError(err, "Couldn't ungroup"));
      },
    }),
    [router, projectId, renameNode, resizeNode, removeNodes, setGroupLook, ungroupNodes],
  );

  // ⌘G: the selected nodes (two or more, none of them groups) as a group.
  const groupable = useMemo(() => {
    const picked = (nodes ?? []).filter((n) => selectedIds.includes(n._id));
    return picked.length >= 2 && picked.every((n) => n.data.type !== "group") ? picked.map((n) => n._id) : null;
  }, [nodes, selectedIds]);
  const groupSelection = useCallback(() => {
    if (!groupable) return;
    createGroup({ nodeIds: groupable }).catch((err) => handleError(err, "Couldn't group those"));
  }, [groupable, createGroup]);
  // ⇧⌘G: the selected group, ungrouped.
  const selectedGroup = useMemo(
    () => nodes?.find((n) => n._id === selectedId && n.data.type === "group")?._id ?? null,
    [nodes, selectedId],
  );

  /**
   * Adds a node with its header's middle at `at`: a point on screen, the
   * middle of the canvas, or (by default) the pointer if it's over the
   * canvas.
   */
  const addNode = useCallback(
    (type: NewNodeType, at?: { x: number; y: number } | "middle") => {
      const pane = paneRef.current?.getBoundingClientRect();
      const middle = pane && { x: pane.x + pane.width / 2, y: pane.y + pane.height / 2 };
      const point = at === "middle" ? middle : (at ?? pointerRef.current ?? middle);
      if (!point) return;
      const flow = screenToFlowPosition(point);
      const { width } = NODE_META[type].defaultSize;
      createNode({ projectId, type, position: { x: flow.x - width / 2, y: flow.y - 20 } }).catch((err) =>
        handleError(err, "Failed to add a node"),
      );
    },
    [createNode, projectId, screenToFlowPosition],
  );

  // What the selected node reads: the lines leading into it, all the way back.
  const upstream = useMemo(
    () => (selectedId && edges ? upstreamEdges(edges, selectedId) : new Set<string>()),
    [edges, selectedId],
  );
  const flowEdges = useMemo<FlowEdge[]>(
    () =>
      (edges ?? []).map((edge) => ({
        id: edge._id,
        source: edge.from,
        target: edge.to,
        animated: upstream.has(edge._id),
        style: upstream.has(edge._id) ? { stroke: "var(--ring)", strokeWidth: 2 } : undefined,
      })),
    [edges, upstream],
  );

  // Only into a node that receives (only those have a left handle), not
  // into itself, and not twice. Loops are refused by the server.
  const isValidConnection: IsValidConnection = useCallback(
    ({ source, target }) =>
      source !== target && !(edges ?? []).some((edge) => edge.from === source && edge.to === target),
    [edges],
  );

  const onConnect = useCallback(
    ({ source, target }: Connection) => {
      connectNodes({ from: source as Id<"nodes">, to: target as Id<"nodes"> }).catch((err) =>
        handleError(err, "Couldn't connect those"),
      );
    },
    [connectNodes],
  );

  // A connection dragged out from a node and dropped on empty canvas: a
  // new chat there, reading that node, its left handle where it was dropped.
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, connection) => {
      if (connection.isValid || connection.fromHandle?.type !== "source" || !connection.fromNode) return;
      if (!(event.target as Element).closest(".react-flow__pane")) return;
      const { clientX, clientY } = "changedTouches" in event ? event.changedTouches[0] : event;
      const flow: XYPosition = screenToFlowPosition({ x: clientX, y: clientY });
      const { height } = NODE_META.chat.defaultSize;
      createNode({
        projectId,
        type: "chat",
        position: { x: flow.x, y: flow.y - height / 2 },
        connectFrom: connection.fromNode.id as Id<"nodes">,
      }).catch((err) => handleError(err, "Failed to add a chat"));
    },
    [createNode, projectId, screenToFlowPosition],
  );

  const { onNodeDragStart, onNodeDrag, onNodeDragStop } = useCanvasDrag(setFlowNodes);

  const onSelectionChange: OnSelectionChangeFunc<CanvasNode> = useCallback(({ nodes: selected }) => {
    setSelectedIds(selected.map((n) => n.data.node._id));
  }, []);

  const zoomToFit = useCallback(
    () => void fitView({ padding: 0.4, duration: reduceMotion ? 0 : 300 }),
    [fitView, reduceMotion],
  );

  // The node in focus, if it's still there. A group has nothing of its own to show.
  const focusId = searchParams.get("focus");
  const focused = focusId ? nodes?.find((n) => n._id === focusId && n.data.type !== "group") : undefined;
  const leaveFocus = useCallback(() => {
    if (focusedHereRef.current) router.back();
    else router.replace(routes.project(projectId));
    focusedHereRef.current = false;
  }, [router, projectId]);

  const canvasShown = !focused && pathname === routes.project(projectId);
  const toggleShortcuts = useCallback(() => setShortcutsOpen((open) => !open), []);
  const newChat = useCallback(() => addNode("chat"), [addNode]);
  const newDocument = useCallback(() => addNode("document"), [addNode]);
  const focusSelected = useMemo(
    () => (selectedId ? () => actions.focus(selectedId) : undefined),
    [selectedId, actions],
  );
  useCanvasKeys({
    enabled: canvasShown,
    onNewChat: newChat,
    onNewDocument: newDocument,
    onFocusSelected: focusSelected,
    onGroup: groupable ? groupSelection : undefined,
    onUngroup: selectedGroup ? () => actions.ungroup(selectedGroup) : undefined,
    onToggleHelp: toggleShortcuts,
  });
  useCanvasCommands({
    projectId,
    nodes,
    selectedId,
    canvasShown,
    actions,
    groupSelection: groupable ? groupSelection : undefined,
    addNode: (type) => addNode(type, "middle"),
    zoomToFit,
    toggleShortcuts,
  });

  if (isLoading) return null;

  return (
    // data-ready-project: the project has drawn; the phone's tab switcher
    // waits for it before revealing the page.
    <div
      ref={paneRef}
      data-ready-project={projectId}
      onMouseMove={(e) => (pointerRef.current = { x: e.clientX, y: e.clientY })}
      onMouseLeave={() => (pointerRef.current = null)}
      className="@container relative h-full w-full overflow-hidden"
    >
      <CanvasActionsProvider value={actions}>
        {/* The canvas stays mounted under a node in focus, so zoom and pan survive. */}
        <div inert={!!focused} className="absolute inset-0">
          <ReactFlow<CanvasNode>
            nodes={displayed}
            edges={flowEdges}
            onNodesChange={onNodesChange}
            onNodeDragStart={onNodeDragStart}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onSelectionChange={onSelectionChange}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            isValidConnection={isValidConnection}
            // ⌘-click (Ctrl-click) on empty canvas: a chat there.
            onPaneClick={(e) => {
              if (e.metaKey || e.ctrlKey) addNode("chat", { x: e.clientX, y: e.clientY });
            }}
            nodeTypes={nodeTypes}
            fitView={!savedViewport}
            fitViewOptions={{ padding: 0.4 }}
            defaultViewport={savedViewport ?? undefined}
            onMoveEnd={(_, viewport) => setStorageItem(viewportKey, viewport)}
            // Deleting goes through the server (and undo), not React Flow's own removal.
            deleteKeyCode={null}
            proOptions={{ hideAttribution: true }}
          >
            <ZoomControls />
            <MiniMap
              nodeStrokeWidth={3}
              zoomable
              pannable
              className="bg-muted/50! border! border-border! rounded-xl! shadow-default!"
            />
          </ReactFlow>
          <CanvasShortcuts expanded={shortcutsOpen} onExpandedChange={setShortcutsOpen} />
        </div>
        <RenderIf condition={!!focused}>
          <div className="absolute inset-0 z-30 bg-background bg-(image:--gradient-panel) motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-98">
            {focused && <FocusView node={focused} onLeave={leaveFocus} />}
          </div>
        </RenderIf>
      </CanvasActionsProvider>
    </div>
  );
}
