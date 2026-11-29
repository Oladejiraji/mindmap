"use client";

import { memo } from "react";
import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { Maximize2 } from "lucide-react";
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

const handle =
  "size-3! rounded-full! border-2! border-white! bg-foreground/25! opacity-0 transition-opacity group-hover:opacity-100";

/**
 * Every node's card: its header (type icon, title, menu) and handles,
 * with the type's own view as the body. Every node can be a source (right
 * handle); only types that receive have a left one.
 */
export const NodeCard = memo(function NodeCard({ data: { node }, selected }: NodeProps<CardNode>) {
  const actions = useCanvasActions();
  const exports = useExport();
  const meta = nodeMeta(node);
  const View = node.data.type === "group" ? null : NODE_VIEWS[node.data.type];

  return (
    <div
      className={cn(
        "group flex size-full flex-col overflow-hidden rounded-3xl bg-white shadow-node",
        selected && "ring-2 ring-ring",
      )}
    >
      <RenderIf condition={meta.receives}>
        <Handle type="target" position={Position.Left} className={handle} />
      </RenderIf>

      <div className="canvas-drag-handle flex h-10 shrink-0 cursor-grab items-center gap-1.5 px-3 active:cursor-grabbing">
        <meta.icon className="size-4 shrink-0 text-fg-tertiary" />
        <NodeTitle
          id={node._id}
          title={node.title}
          onRename={(_, title) => actions.rename(node._id, title)}
          className="text-fg-primary focus-visible:ring-1 focus-visible:ring-ring"
        />
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          <Tip label={<>Focus <Kbd>↵</Kbd></>} side="top">
            <button
              type="button"
              onClick={() => actions.focus(node._id)}
              aria-label={`Focus ${node.title}`}
              className="nodrag flex size-6 cursor-pointer items-center justify-center rounded-md text-fg-tertiary opacity-0 outline-none transition-[opacity,color] group-hover:opacity-100 hover:text-fg-primary focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Maximize2 className="size-3.5" />
            </button>
          </Tip>
          <NodeMenu
            onFocus={() => actions.focus(node._id)}
            onCopy={() => void exports.copyNode(node._id)}
            onDownload={() => void exports.downloadNode(node._id, node.title)}
            onDelete={() => actions.remove([node._id])}
          />
        </span>
      </div>

      <div className="nowheel nodrag min-h-0 flex-1 cursor-default">{View && <View node={node} mode="canvas" />}</div>

      <Handle type="source" position={Position.Right} className={handle} />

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
