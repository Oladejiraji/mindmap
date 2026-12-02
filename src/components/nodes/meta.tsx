import type { ComponentType, SVGProps } from "react";
import { FileSymlink, Image } from "lucide-react";
import type { Doc } from "@convex/dataModel";
import { PROVIDERS } from "@convex-lib/integrations";
import { DEFAULT_SIZES, type NodeSize } from "@convex-lib/nodeSizes";
import { ChatNodeIcon } from "@/components/icons/chat-node-icon";
import { DocumentIcon } from "@/components/icons/document-icon";
import { GridIcon } from "@/components/icons/grid-icon";
import { PdfIcon } from "@/components/icons/pdf-icon";
import { PROVIDER_ICONS } from "@/components/integrations/provider-icons";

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
  /** A node's own icon, where it depends on the node (a linked doc's provider). */
  iconOf?: (node: Pick<Doc<"nodes">, "data">) => ComponentType<SVGProps<SVGSVGElement>>;
  /** A new card's size, until it's resized. */
  defaultSize: NodeSize;
  /** Whether connections can come into it (it has a left handle). Same as the backend's. */
  receives: boolean;
  /**
   * Where opening it goes instead of full screen, if it lives elsewhere (a
   * linked doc): the page, and what to call opening it.
   */
  opensAt?: (node: Doc<"nodes">) => { url: string; label: string } | null;
};

export const NODE_META: Record<NodeType, NodeMeta> = {
  chat: { label: "Chat", icon: ChatNodeIcon, defaultSize: DEFAULT_SIZES.chat, receives: true },
  document: { label: "Document", icon: DocumentIcon, defaultSize: DEFAULT_SIZES.document, receives: false },
  group: { label: "Group", icon: GridIcon, defaultSize: DEFAULT_SIZES.group, receives: false },
  image: { label: "Image", icon: Image, defaultSize: DEFAULT_SIZES.image, receives: false },
  pdf: { label: "PDF", icon: PdfIcon, defaultSize: DEFAULT_SIZES.pdf, receives: false },
  linkedDoc: {
    label: "Linked doc",
    icon: FileSymlink,
    defaultSize: DEFAULT_SIZES.linkedDoc,
    receives: false,
    iconOf: (node) => (node.data.type === "linkedDoc" ? PROVIDER_ICONS[node.data.provider] : FileSymlink),
    opensAt: (node) => {
      if (node.data.type !== "linkedDoc") return null;
      const provider = PROVIDERS[node.data.provider];
      return { url: provider.openUrl(node.data.externalId), label: `Open in ${provider.label}` };
    },
  },
};

/** A node's meta, with its own icon if its type has one per node. */
export function nodeMeta(node: Pick<Doc<"nodes">, "data">): NodeMeta {
  const meta = NODE_META[node.data.type];
  return meta.iconOf ? { ...meta, icon: meta.iconOf(node) } : meta;
}

/** The card's size on the canvas: its own, or its type's default. */
export function nodeSize(node: Pick<Doc<"nodes">, "data" | "size">): NodeSize {
  return node.size ?? nodeMeta(node).defaultSize;
}
