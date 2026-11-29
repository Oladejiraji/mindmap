"use client";

import type { ComponentType } from "react";
import type { Doc } from "@convex/dataModel";
import type { NodeType } from "./meta";

/*
 * What each node type shows inside its card. One view per type, used on
 * the canvas and in focus, so a card is the node itself, not a summary.
 */

export type NodeViewProps = {
  node: Doc<"nodes">;
  /** Small on the canvas, or full screen. */
  mode: "canvas" | "focus";
};

// TODO(canvas-graph step 2, part 2): the chat's conversation and composer, and the document's editor.
function Placeholder({ node }: NodeViewProps) {
  return <p className="p-3 text-body-sm text-fg-tertiary">{node.data.type === "chat" ? "Chat" : "Document"}</p>;
}

export const NODE_VIEWS: Record<Exclude<NodeType, "group">, ComponentType<NodeViewProps>> = {
  chat: Placeholder,
  document: Placeholder,
};
