"use client";

import { memo } from "react";
import { NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { ExternalLink, Maximize2 } from "lucide-react";
import { CustomHandle } from "@/components/auth-canvas/custom-handle";
import { RenderIf } from "@/components/shared/render-if";
import { Kbd } from "@/components/ui/kbd";
import { Tip } from "@/components/ui/tooltip";
import { nodeMeta } from "@/components/nodes/meta";
import { NODE_VIEWS } from "@/components/nodes/views";
import { useExport } from "@/lib/export-markdown";
import { cn } from "@/lib/utils";
import { useCanvasActions } from "./canvas-actions";
import { NodeMenu } from "./nodes/node-menu";
import { NodeTitle } from "./nodes/node-title";
import type { CardNode } from "./use-flow-nodes";

/** The smallest a card can be resized to: room for its header and a few lines. */
const MIN_SIZE = { width: 240, height: 160 };

/**
 * Every node's card, in the old node's design: a rounded card with 8px of
 * padding, a small header (type icon, title, focus and menu), and the
 * type's own view in the rest. A document is blue, like the old root and
 * parent nodes; a chat white, like a leaf. Every node can be a source
 * (right handle); only types that receive have a left one.
 */
export const NodeCard = memo(function NodeCard({ data: { node }, selected }: NodeProps<CardNode>) {
  const actions = useCanvasActions();
  const exports = useExport();
  const meta = nodeMeta(node);
  const opensAt = meta.opensAt?.(node);
  const View = node.data.type === "group" ? null : NODE_VIEWS[node.data.type];
  const blue = node.data.type === "document";

  return (
    <div
      className={cn(
        "group relative flex size-full flex-col rounded-3xl p-2",
        blue ? "bg-primary text-white shadow-node-primary" : "bg-white shadow-node",
        // On blue, the ring is set off by a gap so it doesn't merge into the card.
        selected && (blue ? "ring-2 ring-ring ring-offset-2 ring-offset-background" : "ring-2 ring-ring"),
      )}
    >
      <RenderIf condition={meta.receives}>
        <CustomHandle type="target" position={Position.Left} variant={blue ? "a" : "b"} />
      </RenderIf>

      <div className="canvas-drag-handle flex h-5 shrink-0 cursor-grab items-center justify-between active:cursor-grabbing">
        <div className={cn("flex min-w-0 flex-1 items-center gap-1", blue ? "text-background/87" : "text-fg-primary")}>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <meta.icon className="size-3.5" />
          </span>
          <NodeTitle
            id={node._id}
            title={node.title}
            onRename={(_, title) => actions.rename(node._id, title)}
            className={
              blue
                ? "text-background/87 focus-visible:ring-1 focus-visible:ring-white/30"
                : "text-fg-primary focus-visible:ring-1 focus-visible:ring-ring"
            }
          />
        </div>
        <div className={cn("flex shrink-0 items-center gap-1 pl-2", blue ? "text-background/87" : "text-fg-secondary")}>
          <Tip label={<>{opensAt?.label ?? "Focus"} <Kbd>↵</Kbd></>} side="top">
            <button
              type="button"
              onClick={() => actions.focus(node._id)}
              aria-label={opensAt ? `${opensAt.label}: ${node.title}` : `Focus ${node.title}`}
              className={cn(
                "nodrag flex size-5 cursor-pointer items-center justify-center rounded-md opacity-0 outline-none transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2",
                blue ? "hover:bg-white/10 focus-visible:ring-white/30" : "hover:bg-background-4 focus-visible:ring-ring/50",
              )}
            >
              {opensAt ? <ExternalLink className="size-3" /> : <Maximize2 className="size-3" />}
            </button>
          </Tip>
          <NodeMenu
            onFocus={() => actions.focus(node._id)}
            opensAtLabel={opensAt?.label}
            onCopy={() => void exports.copyNode(node._id)}
            onDownload={() => void exports.downloadNode(node._id, node.title)}
            onDelete={() => actions.remove([node._id])}
          />
        </div>
      </div>

      <div className="nowheel nodrag mt-3 flex min-h-0 flex-1 cursor-default flex-col">
        {View && <View node={node} mode="canvas" />}
      </div>

      <CustomHandle type="source" position={Position.Right} variant={blue ? "a" : "b"} />

      <NodeResizer
        isVisible={selected}
        minWidth={MIN_SIZE.width}
        minHeight={MIN_SIZE.height}
        lineClassName="border-transparent!"
        handleClassName="size-2.5! rounded-full! border-2! border-white! bg-ring!"
        onResizeEnd={(_, { x, y, width, height }) => actions.resize(node._id, { width, height }, { x, y })}
      />
    </div>
  );
});
