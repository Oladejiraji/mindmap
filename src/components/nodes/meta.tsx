import type { ComponentType, SVGProps } from "react";
import { FileText, Image } from "lucide-react";
import type { Doc } from "@convex/dataModel";
import { DEFAULT_SIZES, type NodeSize } from "@convex-lib/nodeSizes";
import { ChatNodeIcon } from "@/components/icons/chat-node-icon";
import { DocumentIcon } from "@/components/icons/document-icon";
import { GridIcon } from "@/components/icons/grid-icon";

/*
 * What every node type is called, looks like at a glance, and how big its
 * card starts. Light on purpose: tabs, search and the palette read it
 * without loading the cards themselves (views.tsx). Mirrors the backend's
 * convex/nodeTypes.
 */

export type NodeType = Doc<"nodes">["data"]["type"];
export type { NodeSize };

export type NodeMeta = {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** A new card's size, until it's resized. */
  defaultSize: NodeSize;
  /** Whether connections can come into it (it has a left handle). Same as the backend's. */
  receives: boolean;
};

export const NODE_META: Record<NodeType, NodeMeta> = {
  chat: { label: "Chat", icon: ChatNodeIcon, defaultSize: DEFAULT_SIZES.chat, receives: true },
  document: { label: "Document", icon: DocumentIcon, defaultSize: DEFAULT_SIZES.document, receives: false },
  group: { label: "Group", icon: GridIcon, defaultSize: DEFAULT_SIZES.group, receives: false },
  image: { label: "Image", icon: Image, defaultSize: DEFAULT_SIZES.image, receives: false },
  pdf: { label: "PDF", icon: FileText, defaultSize: DEFAULT_SIZES.pdf, receives: false },
};

export function nodeMeta(node: Pick<Doc<"nodes">, "data">): NodeMeta {
  return NODE_META[node.data.type];
}

/** The card's size on the canvas: its own, or its type's default. */
export function nodeSize(node: Pick<Doc<"nodes">, "data" | "size">): NodeSize {
  return node.size ?? nodeMeta(node).defaultSize;
}
