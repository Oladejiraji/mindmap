"use client";

import { useCallback, useRef, type Dispatch, type SetStateAction } from "react";
import { useReactFlow, type OnNodeDrag, type XYPosition } from "@xyflow/react";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { handleError } from "@/lib/handle-error";
import type { CanvasNode } from "./use-flow-nodes";

/*
 * Dragging on the canvas. A dragged group carries its members: while it
 * moves they move with it (here, in React Flow's state), and on drop one
 * groups.move saves them all. Everything else dragged is saved where it
 * was dropped. A member dragged along with its own group isn't moved twice.
 */

export function useCanvasDrag(setFlowNodes: Dispatch<SetStateAction<CanvasNode[]>>) {
  const { getNodes } = useReactFlow<CanvasNode>();
  const moveNodes = useMutation(api.nodes.move);
  const moveGroup = useMutation(api.groups.move);
  // Where everything was drawn when the drag started (a box is drawn
  // around its members, not where it's stored).
  const startRef = useRef(new Map<string, XYPosition>());

  const onNodeDragStart: OnNodeDrag<CanvasNode> = useCallback(() => {
    startRef.current = new Map(getNodes().map((n) => [n.id, n.position]));
  }, [getNodes]);

  const onNodeDrag: OnNodeDrag<CanvasNode> = useCallback(
    (_event, _node, dragged) => {
      const draggedIds = new Set(dragged.map((n) => n.id));
      const deltas = new Map(
        dragged
          .filter((n) => n.type === "group")
          .map((group) => [group.id, delta(startRef.current.get(group.id), group.position)]),
      );
      if (deltas.size === 0) return;
      setFlowNodes((nodes) =>
        nodes.map((n) => {
          const by = n.data.node.groupId && deltas.get(n.data.node.groupId);
          const start = startRef.current.get(n.id);
          if (!by || !start || draggedIds.has(n.id)) return n;
          return { ...n, position: { x: start.x + by.x, y: start.y + by.y } };
        }),
      );
    },
    [setFlowNodes],
  );

  const onNodeDragStop: OnNodeDrag<CanvasNode> = useCallback(
    (_event, _node, dragged) => {
      const groups = dragged.filter((n) => n.type === "group");
      const movedWith = new Set(groups.map((g) => g.id));
      const loose = dragged.filter((n) => n.type !== "group" && !movedWith.has(n.data.node.groupId ?? ""));
      for (const group of groups) {
        moveGroup({ groupId: group.id as Id<"nodes">, delta: delta(startRef.current.get(group.id), group.position) }).catch(
          (err) => handleError(err, "Failed to move the group"),
        );
      }
      if (loose.length > 0) {
        moveNodes({ moves: loose.map((n) => ({ nodeId: n.id as Id<"nodes">, position: n.position })) }).catch((err) =>
          handleError(err, "Failed to save position"),
        );
      }
    },
    [moveGroup, moveNodes],
  );

  return { onNodeDragStart, onNodeDrag, onNodeDragStop };
}

function delta(from: XYPosition | undefined, to: XYPosition): XYPosition {
  return from ? { x: to.x - from.x, y: to.y - from.y } : { x: 0, y: 0 };
}
