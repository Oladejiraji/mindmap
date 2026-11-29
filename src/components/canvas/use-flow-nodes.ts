"use client";

import { useMemo, useState } from "react";
import { useNodesState, type Node as FlowNode } from "@xyflow/react";
import type { Doc } from "@convex/dataModel";
import { nodeSize } from "@/components/nodes/meta";
import { groupBox } from "@/lib/group-box";

/*
 * The canvas's nodes as React Flow holds them. React Flow owns the array,
 * because it keeps per-node state (drag position, measured size,
 * selection) that's lost if the array is replaced mid-interaction. So
 * nodes from Convex are merged in only when something real changed
 * (added, removed, moved, resized, renamed, regrouped), and a node being
 * dragged keeps where it is until it's dropped and saved.
 */

/** A node on the canvas as React Flow holds it: the node row, nothing derived. */
export type CardNode = FlowNode<{ node: Doc<"nodes"> }, "card">;
export type GroupNode = FlowNode<{ node: Doc<"nodes">; members: number }, "group">;
export type CanvasNode = CardNode | GroupNode;

function toFlow(node: Doc<"nodes">): CanvasNode {
  const size = nodeSize(node);
  const base = { id: node._id, position: node.position, width: size.width, height: size.height };
  // A group is dragged by any part of it; a card by its header.
  if (node.data.type === "group") return { ...base, type: "group", data: { node, members: 0 } };
  return { ...base, type: "card", dragHandle: ".canvas-drag-handle", data: { node } };
}

/** What makes a node worth merging again: everything the card or React Flow reads. */
function fingerprint(nodes: Doc<"nodes">[]): string {
  return nodes
    .map((n) =>
      [n._id, n.title, n.position.x, n.position.y, n.size?.width, n.size?.height, n.groupId, JSON.stringify(n.data)].join(
        ":",
      ),
    )
    .join("|");
}

/** Highlights a card's outline: a member of the selected loose group. */
const HIGHLIGHT = "[&>div]:ring-2 [&>div]:ring-ring/40";

/**
 * What React Flow draws: the nodes as held, with each group in its look. A
 * box wraps its members where they are now (so it follows them mid-drag)
 * and sits behind them; a loose group is its own small card, and while
 * it's selected its members are outlined.
 */
function withGroups(nodes: CanvasNode[]): CanvasNode[] {
  const members = new Map<string, CanvasNode[]>();
  for (const n of nodes) {
    const groupId = n.data.node.groupId;
    if (groupId) members.set(groupId, [...(members.get(groupId) ?? []), n]);
  }
  const highlighted = new Set(
    nodes
      .filter((n) => n.type === "group" && n.selected && n.data.node.data.type === "group" && n.data.node.data.look === "loose")
      .flatMap((n) => (members.get(n.id) ?? []).map((m) => m.id)),
  );
  return nodes.map((n): CanvasNode => {
    if (n.type === "group") {
      const own = members.get(n.id) ?? [];
      const look = n.data.node.data.type === "group" ? n.data.node.data.look : "loose";
      const box =
        look === "box"
          ? groupBox(
              own.map((m) => ({
                ...m.position,
                width: m.measured?.width ?? m.width ?? 0,
                height: m.measured?.height ?? m.height ?? 0,
              })),
            )
          : null;
      const data = n.data.members === own.length ? n.data : { ...n.data, members: own.length };
      return box
        ? { ...n, data, position: { x: box.x, y: box.y }, width: box.width, height: box.height, zIndex: -1 }
        : { ...n, data };
    }
    return highlighted.has(n.id) ? { ...n, className: HIGHLIGHT } : n;
  });
}

export function useFlowNodes(nodes: Doc<"nodes">[] | undefined) {
  const incoming = useMemo(() => (nodes ?? []).map(toFlow), [nodes]);
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<CanvasNode>(incoming);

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
        return { ...existing, ...next, position: existing.dragging ? existing.position : next.position } as CanvasNode;
      });
    });
  }

  const displayed = useMemo(() => withGroups(flowNodes), [flowNodes]);
  return { flowNodes, displayed, setFlowNodes, onNodesChange };
}
