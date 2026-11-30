"use client";

import type { ComponentType } from "react";
import type { Doc } from "@convex/dataModel";
import type { NodeType } from "./meta";
import { ChatView } from "./chat-view";
import { DocumentView } from "./document-view";
import { ImageView, PdfView } from "./file-views";
import { LinkedDocView } from "./linked-doc-view";

/*
 * What each node type shows. One view per type, used in its card on the
 * canvas and in focus, so a card is the node itself, not a summary.
 * Groups have no view: they're drawn by the canvas around their members.
 */

export type NodeViewProps = {
  node: Doc<"nodes">;
  /** In its card on the canvas, or full screen. */
  mode: "canvas" | "focus";
};

export const NODE_VIEWS: Record<Exclude<NodeType, "group">, ComponentType<NodeViewProps>> = {
  chat: ChatView,
  document: DocumentView,
  image: ImageView,
  pdf: PdfView,
  linkedDoc: LinkedDocView,
};
