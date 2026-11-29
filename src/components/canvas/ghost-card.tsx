"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { NODE_META } from "@/components/nodes/meta";
import { EditMarkdown } from "@/components/shared/edit-markdown";
import { RenderIf } from "@/components/shared/render-if";
import { toggleSkipped } from "@/lib/suggestion-review";
import { cn } from "@/lib/utils";
import type { GhostNode } from "./suggestion-previews";

/** Hidden handles, so the dashed lines of a suggestion can end on a ghost. */
const hiddenHandle = "opacity-0! pointer-events-none!";

/**
 * A node the AI suggests, where it will go if accepted: dashed and faded,
 * like a card that isn't there yet. Skip leaves it out when accepting (it
 * fades further, and its connections go); Undo puts it back. It can't be
 * dragged, selected or connected.
 */
export const GhostCard = memo(function GhostCard({ data }: NodeProps<GhostNode>) {
  const { suggestionId, index, type, title, content, skipped } = data;
  const meta = NODE_META[type];

  return (
    <div
      className={cn(
        "group flex size-full flex-col overflow-hidden rounded-3xl border border-dashed border-brand-solid/40 bg-white/70 transition-opacity motion-safe:animate-in motion-safe:fade-in-0",
        skipped && "opacity-40",
      )}
    >
      <Handle type="target" position={Position.Left} className={hiddenHandle} isConnectable={false} />
      <div className="flex h-10 shrink-0 items-center gap-1.5 px-3 text-fg-secondary">
        <meta.icon className="size-4 shrink-0 opacity-60" />
        <span className="min-w-0 truncate text-body-sm font-medium">{title}</span>
        <span className="shrink-0 text-caption-lg text-fg-tertiary">· suggested</span>
        <button
          type="button"
          aria-pressed={skipped}
          onClick={(e) => {
            // A click on a node also selects it.
            e.stopPropagation();
            toggleSkipped(suggestionId, index);
          }}
          className={cn(
            "nodrag nopan ml-auto shrink-0 cursor-pointer rounded-sm pl-2 text-caption-lg leading-5 whitespace-nowrap text-fg-secondary underline decoration-fg-tertiary/50 underline-offset-2 outline-none hover:text-fg-primary focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring",
            // Skipped: always shown, so it's clear how to undo.
            !skipped && "opacity-0 group-hover:opacity-100",
          )}
        >
          {skipped ? "Skipped · Undo" : "Skip"}
        </button>
      </div>
      <RenderIf condition={type === "document" && !!content}>
        <div className="nowheel node-markdown min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 text-fg-secondary">
          <EditMarkdown markdown={content} />
        </div>
      </RenderIf>
      <RenderIf condition={type === "chat"}>
        <p className="px-3 text-body-sm text-fg-tertiary">A new chat.</p>
      </RenderIf>
      <Handle type="source" position={Position.Right} className={hiddenHandle} isConnectable={false} />
    </div>
  );
});
