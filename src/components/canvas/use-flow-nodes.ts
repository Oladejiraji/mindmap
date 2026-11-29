"use client";

import { useMemo, useState } from "react";
import { useNodesState } from "@xyflow/react";
import type { Doc } from "@convex/dataModel";
import { nodeSize } from "@/components/nodes/meta";
import type { CardNode } from "./node-card";

/*
 * The canvas's nodes as React Flow holds them. React Flow owns the array,
 * because it keeps per-node state (drag position, measured size,
 * selection) that's lost if the array is replaced mid-interaction. So
 * nodes from Convex are merged in only when something real changed
 * (added, removed, moved, resized, renamed, regrouped), and a node being
 * dragged keeps where it is until it's dropped and saved.
 */

function toFlow(node: Doc<"nodes">): CardNode {
  const size = nodeSize(node);
  return {
    id: node._id,
    type: "card",
    position: node.position,
    width: size.width,
    height: size.height,
    dragHandle: ".canvas-drag-handle",
    data: { node },
  };
}

/** What makes a node worth merging again: everything the card or React Flow reads. */
function fingerprint(nodes: Doc<"nodes">[]): string {
  return nodes
    .map((n) => [n._id, n.title, n.position.x, n.position.y, n.size?.width, n.size?.height, n.groupId, JSON.stringify(n.data)].join(":"))
    .join("|");
}

export function useFlowNodes(nodes: Doc<"nodes">[] | undefined) {
  const incoming = useMemo(() => (nodes ?? []).map(toFlow), [nodes]);
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<CardNode>(incoming);

  // Merged while rendering, when the data changes (not in an effect), so
  // a new node shows in the same frame it arrives.
  const key = nodes ? fingerprint(nodes) : "";
  const [mergedKey, setMergedKey] = useState(key);
  if (key !== mergedKey) {
    setMergedKey(key);
    setFlowNodes((prev) => {
      const current = new Map(prev.map((n) => [n.id, n]));
      return incoming.map((next) => {
        const existing = current.get(next.id);
        if (!existing) return next;
        // Mid-drag: keep React Flow's position until the drop is saved.
        return { ...existing, ...next, position: existing.dragging ? existing.position : next.position };
      });
    });
  }

  return { flowNodes, setFlowNodes, onNodesChange };
}
