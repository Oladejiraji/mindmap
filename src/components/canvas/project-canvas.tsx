"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  type OnEdgesChange,
  type OnSelectionChangeFunc,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { NODE_META, nodeMeta } from "@/components/nodes/meta";
import { RenderIf } from "@/components/shared/render-if";
import { upstreamEdges } from "@/lib/graph";
import { handleError } from "@/lib/handle-error";
import { routes } from "@/lib/routes";
import { getStorageItem, setStorageItem } from "@/lib/storage";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { CanvasActionsProvider, type CanvasActions } from "./canvas-actions";
import { CanvasShortcuts } from "./canvas-shortcuts";
import { FocusView } from "./focus-view";
import { GhostCard } from "./ghost-card";
import { GroupCard } from "./group-card";
import { NodeCard } from "./node-card";
import { useCanvasCommands } from "./use-canvas-commands";
import { useCanvasDrag } from "./use-canvas-drag";
import { useCanvasEdits } from "./use-canvas-edits";
import { useCanvasKeys, type CanvasKeyActions } from "./use-canvas-keys";
import { useFlowNodes, type CanvasNode } from "./use-flow-nodes";
import { DocumentPreviewsProvider, useSuggestionPreviews } from "./suggestion-previews";
import { useTidy } from "./use-tidy";
import { ZoomControls } from "./zoom-controls";
import { CanvasContextMenu } from "./canvas-context-menu";
import { useCanvasFileDrop } from "./canvas-file-drop";
import { dropPositions } from "@/lib/dropped-files";
import { canvasSelection } from "@/lib/canvas-hints";

/*
 * A project's canvas: its nodes as cards where they were put, and the
 * connections between them. Everything comes from two live queries
 * (nodes.list, edges.list), so any change, from here or anywhere, shows
 * up on its own. Changes made here go through useCanvasEdits, so each can
 * be undone.
 */

const nodeTypes: NodeTypes = { card: NodeCard, group: GroupCard, ghost: GhostCard };

/** The types you add by hand. */
type NewNodeType = "chat" | "document";
type Point = { x: number; y: number };

export function ProjectCanvas({ projectId }: { projectId: Id<"projects"> }) {
  return (
    // Keyed by project: each canvas has its own React Flow state and undo history.
    <ReactFlowProvider key={projectId}>
      <Canvas projectId={projectId} />
    </ReactFlowProvider>
  );
}

function Canvas({ projectId }: { projectId: Id<"projects"> }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const reduceMotion = useReducedMotion();
  const { fitView, screenToFlowPosition, getInternalNode, getViewport, setCenter } = useReactFlow<CanvasNode>();
  const { data: nodes, isLoading } = useAuthedConvexQuery(api.nodes.list, { projectId });
  const { data: edges } = useAuthedConvexQuery(api.edges.list, { projectId });
  const { flowNodes, displayed, setFlowNodes, onNodesChange } = useFlowNodes(nodes);
  const edits = useCanvasEdits(projectId);
  // Waiting suggestions, drawn over the canvas: ghost nodes, dashed lines, edited documents.
  const previews = useSuggestionPreviews(projectId);
  const renameNode = useMutation(api.nodes.rename);
  const [selectedIds, setSelectedIds] = useState<Id<"nodes">[]>([]);
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<ReadonlySet<string>>(new Set());
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Where the pointer last was over the canvas, on screen: where C and D add a node.
  const pointerRef = useRef<Point | null>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  // Whether the node in focus was opened from this canvas: then leaving
  // goes back in history, rather than adding another step to it.
  const focusedHereRef = useRef(false);

  // Zoom and pan per project, in this browser (they depend on screen
  // size). Without one, the canvas fits the screen.
  const viewportKey = `viewport:${projectId}`;
  const [savedViewport] = useState(() => getStorageItem<Viewport>(viewportKey));

  const byId = useMemo(() => new Map((nodes ?? []).map((n) => [n._id, n])), [nodes]);

  const actions = useMemo<CanvasActions>(
    () => ({
      focus: (nodeId) => {
        // A node that lives elsewhere (a linked doc) opens there instead.
        const node = byId.get(nodeId);
        const elsewhere = node && nodeMeta(node).opensAt?.(node);
        if (elsewhere) {
          window.open(elsewhere.url, "_blank", "noopener,noreferrer");
          return;
        }
        focusedHereRef.current = true;
        router.push(routes.focus(projectId, nodeId));
      },
      // A rename is text, like typing: not an undo step.
      rename: (nodeId, title) => {
        renameNode({ nodeId, title }).catch((err) => handleError(err, "Failed to rename"));
      },
      resize: (nodeId, size, position) => {
        const node = byId.get(nodeId);
        if (node) void edits.resize(nodeId, { size: node.size ?? null, position: node.position }, { size, position });
      },
      remove: (nodeIds) => void edits.remove(nodeIds),
      setLook: (groupId, look) => {
        const node = byId.get(groupId);
        if (node?.data.type === "group") void edits.setLook(groupId, node.data.look, look);
      },
      ungroup: (groupId) => void edits.ungroup(groupId),
      acceptSuggestion: (suggestionId, skip) => edits.acceptSuggestion(suggestionId, skip),
    }),
    [router, projectId, renameNode, byId, edits],
  );

  /**
   * Adds a node with its header's middle at `at`: a point on screen, the
   * middle of the canvas, or (by default) the pointer if it's over the
   * canvas.
   */
  const addNode = useCallback(
    (type: NewNodeType, at?: Point | "middle") => {
      const pane = paneRef.current?.getBoundingClientRect();
      const middle = pane && { x: pane.x + pane.width / 2, y: pane.y + pane.height / 2 };
      const point = at === "middle" ? middle : (at ?? pointerRef.current ?? middle);
      if (!point) return;
      const flow = screenToFlowPosition(point);
      const { width } = NODE_META[type].defaultSize;
      void edits.addNode({ type, position: { x: flow.x - width / 2, y: flow.y - 20 } });
    },
    [edits, screenToFlowPosition],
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
        selected: selectedEdgeIds.has(edge._id),
        animated: upstream.has(edge._id),
        style: upstream.has(edge._id) ? { stroke: "var(--ring)", strokeWidth: 2 } : undefined,
      })),
    [edges, upstream, selectedEdgeIds],
  );
  // React Flow draws the ghosts too; they're not in its state, so nothing about them is saved.
  const allNodes = useMemo(() => [...displayed, ...previews.ghosts] as CanvasNode[], [displayed, previews.ghosts]);
  const allEdges = useMemo(() => [...flowEdges, ...previews.edges], [flowEdges, previews.edges]);
  // Connections come from Convex, not React Flow's state: only their selection is kept here.
  const onEdgesChange: OnEdgesChange = useCallback((changes) => {
    const selects = changes.filter((c) => c.type === "select");
    if (selects.length === 0) return;
    setSelectedEdgeIds((current) => {
      const next = new Set(current);
      for (const change of selects) {
        if (change.selected) next.add(change.id);
        else next.delete(change.id);
      }
      return next;
    });
  }, []);

  // Only into a node that receives (only those have a left handle), not
  // into itself, and not twice. Loops are refused by the server.
  const isValidConnection: IsValidConnection = useCallback(
    ({ source, target }) =>
      source !== target && !(edges ?? []).some((edge) => edge.from === source && edge.to === target),
    [edges],
  );
  const onConnect = useCallback(
    ({ source, target }: Connection) => void edits.connect(source as Id<"nodes">, target as Id<"nodes">),
    [edits],
  );
  // A connection dragged out from a node and dropped on empty canvas: a
  // new chat there, reading that node, its left handle where it was dropped.
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, connection) => {
      if (connection.isValid || connection.fromHandle?.type !== "source" || !connection.fromNode) return;
      if (!(event.target as Element).closest(".react-flow__pane")) return;
      const { clientX, clientY } = "changedTouches" in event ? event.changedTouches[0] : event;
      const flow = screenToFlowPosition({ x: clientX, y: clientY });
      const { height } = NODE_META.chat.defaultSize;
      void edits.addNode({
        type: "chat",
        position: { x: flow.x, y: flow.y - height / 2 },
        connectFrom: connection.fromNode.id as Id<"nodes">,
      });
    },
    [edits, screenToFlowPosition],
  );

  const { onNodeDragStart, onNodeDrag, onNodeDragStop } = useCanvasDrag(setFlowNodes, edits);

  const onSelectionChange: OnSelectionChangeFunc<CanvasNode> = useCallback(({ nodes: selected }) => {
    setSelectedIds(selected.map((n) => n.data.node._id));
  }, []);

  const zoomToFit = useCallback(
    () => void fitView({ padding: 0.4, duration: reduceMotion ? 0 : 300 }),
    [fitView, reduceMotion],
  );
  const tidy = useTidy({ edges, setFlowNodes, edits, zoomToFit });

  // ⌘G: the selected nodes (two or more, none of them groups) as a group.
  const groupable = useMemo(() => {
    const picked = selectedIds.flatMap((id) => byId.get(id) ?? []);
    return picked.length >= 2 && picked.every((n) => n.data.type !== "group") ? picked.map((n) => n._id) : null;
  }, [byId, selectedIds]);
  const groupSelection = useMemo(() => (groupable ? () => void edits.group(groupable) : undefined), [groupable, edits]);
  // ⇧⌘G: the selected group, ungrouped.
  const selectedGroup = selectedId && byId.get(selectedId)?.data.type === "group" ? selectedId : null;

  // The node in focus, if it's still there. A group has nothing of its own to show.
  const focusId = searchParams.get("focus");
  const focused = focusId ? nodes?.find((n) => n._id === focusId && n.data.type !== "group") : undefined;

  // What the hint pill describes.
  const hintSelection = canvasSelection({
    nodes: selectedIds.flatMap((id) => byId.get(id) ?? []),
    connections: selectedEdgeIds.size,
    suggestionNodeIds: previews.waiting,
  });

  // Where pasted and picked files go: the pointer if it's over the canvas, else its middle.
  const pointerOrMiddle = useCallback(() => {
    const pane = paneRef.current?.getBoundingClientRect();
    return pointerRef.current ?? (pane ? { x: pane.x + pane.width / 2, y: pane.y + pane.height / 2 } : null);
  }, []);

  // Dropped, pasted or picked files become documents and file nodes, in a
  // row from where they landed: the documents first, then the rest.
  const fileDrop = useCanvasFileDrop({
    enabled: !focused,
    pointer: pointerOrMiddle,
    onFiles: ({ documents, media }, at) => {
      const widths = [
        ...documents.map(() => NODE_META.document.defaultSize.width),
        ...media.map((m) => (m.size ?? NODE_META[m.kind].defaultSize).width),
      ];
      const positions = dropPositions(widths, screenToFlowPosition(at));
      if (documents.length) {
        void edits.importDocuments(documents.map((doc, i) => ({ ...doc, position: positions[i] })));
      }
      if (media.length) {
        void edits.addFiles(
          media.map((m, i) => ({
            file: m.file,
            title: m.title,
            size: m.size,
            preview: m.preview,
            pageCount: m.pageCount,
            position: positions[documents.length + i],
          })),
        );
      }
    },
    onLink: (url, at) => void edits.addLinkedDoc(url, screenToFlowPosition(at)),
  });

  const leaveFocus = useCallback(() => {
    if (focusedHereRef.current) router.back();
    else router.replace(routes.project(projectId));
    focusedHereRef.current = false;
  }, [router, projectId]);

  // ?node=<id> (a search result): select that node and bring it into view,
  // then drop the parameter so a reload doesn't jump again. Waits for the
  // node to be drawn. Syncs the URL into React Flow's viewport, outside React.
  const revealId = searchParams.get("node");
  const revealDrawn = !!revealId && flowNodes.some((n) => n.id === revealId);
  useEffect(() => {
    if (!revealId || (!revealDrawn && nodes === undefined)) return;
    const internal = revealDrawn ? getInternalNode(revealId) : undefined;
    if (internal) {
      setFlowNodes((all) => all.map((n) => ({ ...n, selected: n.id === revealId })));
      const { x, y } = internal.internals.positionAbsolute;
      const width = internal.measured.width ?? internal.width ?? 0;
      const height = internal.measured.height ?? internal.height ?? 0;
      // At least readable, never further out than you were.
      const zoom = Math.max(getViewport().zoom, 0.8);
      void setCenter(x + width / 2, y + height / 2, { zoom, duration: reduceMotion ? 0 : 300 });
    }
    router.replace(routes.project(projectId), { scroll: false });
  }, [revealId, revealDrawn, nodes, getInternalNode, getViewport, setCenter, setFlowNodes, reduceMotion, router, projectId]);

  const canvasShown = !focused && pathname === routes.project(projectId);
  const toggleShortcuts = useCallback(() => setShortcutsOpen((open) => !open), []);

  const keys = useMemo<CanvasKeyActions>(
    () => ({
      onNewChat: () => addNode("chat"),
      onNewDocument: () => addNode("document"),
      onFocusSelected: selectedId ? () => actions.focus(selectedId) : undefined,
      onDelete:
        selectedIds.length > 0 || selectedEdgeIds.size > 0
          ? () => void edits.remove(selectedIds, [...selectedEdgeIds] as Id<"edges">[])
          : undefined,
      onTidy: tidy,
      onGroup: groupSelection,
      onUngroup: selectedGroup ? () => actions.ungroup(selectedGroup) : undefined,
      onUndo: () => void edits.undo(),
      onRedo: () => void edits.redo(),
      onToggleHelp: toggleShortcuts,
    }),
    [addNode, selectedId, selectedIds, selectedEdgeIds, actions, edits, tidy, groupSelection, selectedGroup, toggleShortcuts],
  );
  useCanvasKeys(canvasShown, keys);
  useCanvasCommands({
    projectId,
    nodes,
    selectedId,
    canvasShown,
    actions,
    groupSelection,
    addNode: (type) => addNode(type, "middle"),
    tidy,
    undo: keys.onUndo,
    redo: keys.onRedo,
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
      {...fileDrop.handlers}
      className="@container relative h-full w-full overflow-hidden"
    >
      {fileDrop.elements}
      <CanvasActionsProvider value={actions}>
        <DocumentPreviewsProvider value={previews.documents}>
          {/* The canvas stays mounted under a node in focus, so zoom and pan survive. */}
          <div inert={!!focused} className="absolute inset-0">
            <CanvasContextMenu onAdd={addNode} onAddFile={fileDrop.pick} onTidy={tidy} onZoomToFit={zoomToFit}>
              <ReactFlow<CanvasNode>
                nodes={allNodes}
                edges={allEdges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onNodeDragStart={onNodeDragStart}
                onNodeDrag={onNodeDrag}
                onNodeDragStop={onNodeDragStop}
                onSelectionChange={onSelectionChange}
                onConnect={onConnect}
                // The canvas's menu is for empty canvas: nodes, connections
                // and the selection don't pass a right-click on to it.
                onNodeContextMenu={(e) => e.stopPropagation()}
                onEdgeContextMenu={(e) => e.stopPropagation()}
                onSelectionContextMenu={(e) => e.stopPropagation()}
                onConnectEnd={onConnectEnd}
                isValidConnection={isValidConnection}
                // ⌘-click (Ctrl-click) on empty canvas: a chat there.
                onPaneClick={(e) => {
                  if (e.metaKey || e.ctrlKey) addNode("chat", { x: e.clientX, y: e.clientY });
                }}
                nodeTypes={nodeTypes}
              // Stepped lines, as the old canvas drew them.
              defaultEdgeOptions={{ type: "smoothstep" }}
                fitView={!savedViewport}
                fitViewOptions={{ padding: 0.4 }}
                defaultViewport={savedViewport ?? undefined}
                onMoveEnd={(_, viewport) => setStorageItem(viewportKey, viewport)}
                // Shift-click (or ⌘/Ctrl-click) adds to the selection; Shift-drag
                // on empty canvas draws a selection box.
                multiSelectionKeyCode={["Shift", "Meta", "Control"]}
                // Deleting goes through the server (and undo), not React Flow's own removal.
                deleteKeyCode={null}
                proOptions={{ hideAttribution: true }}
              >
                <ZoomControls onTidy={tidy} />
                <MiniMap
                  nodeStrokeWidth={3}
                  zoomable
                  pannable
                  className="bg-muted/50! border! border-border! rounded-xl! shadow-default!"
                />
              </ReactFlow>
            </CanvasContextMenu>
            <CanvasShortcuts selection={hintSelection} expanded={shortcutsOpen} onExpandedChange={setShortcutsOpen} />
          </div>
          <RenderIf condition={!!focused}>
            <div className="absolute inset-0 z-30 bg-background bg-(image:--gradient-panel) motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-98">
              {focused && <FocusView node={focused} onLeave={leaveFocus} />}
            </div>
          </RenderIf>
        </DocumentPreviewsProvider>
      </CanvasActionsProvider>
    </div>
  );
}
