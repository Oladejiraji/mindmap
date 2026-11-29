"use client";

import { useCallback, useMemo, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  MiniMap,
  useReactFlow,
  type Edge as FlowEdge,
  type NodeTypes,
  type OnNodeDrag,
  type OnSelectionChangeFunc,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { handleError } from "@/lib/handle-error";
import { routes } from "@/lib/routes";
import { getStorageItem, setStorageItem } from "@/lib/storage";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { CanvasActionsProvider, type CanvasActions } from "./canvas-actions";
import { NodeCard, type CardNode } from "./node-card";
import { useCanvasCommands } from "./use-canvas-commands";
import { useFlowNodes } from "./use-flow-nodes";
import { ZoomControls } from "./zoom-controls";

/*
 * A project's canvas: its nodes as cards where they were put, and the
 * connections between them. Everything comes from two live queries
 * (nodes.list, edges.list), so any change, from here or anywhere, shows
 * up on its own.
 */

const nodeTypes: NodeTypes = { card: NodeCard };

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
  const { fitView } = useReactFlow();
  const { data: nodes, isLoading } = useAuthedConvexQuery(api.nodes.list, { projectId });
  const { data: edges } = useAuthedConvexQuery(api.edges.list, { projectId });
  const { flowNodes, onNodesChange } = useFlowNodes(nodes);
  const moveNodes = useMutation(api.nodes.move);
  const renameNode = useMutation(api.nodes.rename);
  const removeNodes = useMutation(api.nodes.remove);
  const [selectedId, setSelectedId] = useState<Id<"nodes"> | null>(null);

  // Zoom and pan per project, in this browser (they depend on screen
  // size). Without one, the canvas fits the screen.
  const viewportKey = `viewport:${projectId}`;
  const [savedViewport] = useState(() => getStorageItem<Viewport>(viewportKey));

  const actions = useMemo<CanvasActions>(
    () => ({
      focus: (nodeId) => router.push(routes.focus(projectId, nodeId)),
      rename: (nodeId, title) => {
        renameNode({ nodeId, title }).catch((err) => handleError(err, "Failed to rename"));
      },
      remove: (nodeIds) => {
        removeNodes({ nodeIds }).catch((err) => handleError(err, "Failed to delete"));
      },
    }),
    [router, projectId, renameNode, removeNodes],
  );

  const flowEdges = useMemo<FlowEdge[]>(
    () => (edges ?? []).map((edge) => ({ id: edge._id, source: edge.from, target: edge.to })),
    [edges],
  );

  // Saves where everything dragged was dropped (one node, or a selection).
  const onNodeDragStop: OnNodeDrag<CardNode> = useCallback(
    (_event, _node, dragged) => {
      moveNodes({
        moves: dragged.map((n) => ({ nodeId: n.data.node._id, position: n.position })),
      }).catch((err) => handleError(err, "Failed to save position"));
    },
    [moveNodes],
  );

  const onSelectionChange: OnSelectionChangeFunc<CardNode> = useCallback(({ nodes: selected }) => {
    setSelectedId(selected.length === 1 ? selected[0].data.node._id : null);
  }, []);

  const zoomToFit = useCallback(
    () => void fitView({ padding: 0.4, duration: reduceMotion ? 0 : 300 }),
    [fitView, reduceMotion],
  );

  useCanvasCommands({
    projectId,
    nodes,
    selectedId,
    canvasShown: !searchParams.get("focus") && pathname === routes.project(projectId),
    actions,
    zoomToFit,
  });

  if (isLoading) return null;

  return (
    // data-ready-project: the project has drawn; the phone's tab switcher
    // waits for it before revealing the page.
    <div data-ready-project={projectId} className="@container relative h-full w-full overflow-hidden">
      <CanvasActionsProvider value={actions}>
        <ReactFlow<CardNode>
          nodes={flowNodes}
          edges={flowEdges}
          onNodesChange={onNodesChange}
          onNodeDragStop={onNodeDragStop}
          onSelectionChange={onSelectionChange}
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
      </CanvasActionsProvider>
    </div>
  );
}
