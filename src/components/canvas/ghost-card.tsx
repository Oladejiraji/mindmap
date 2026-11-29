"use client";

import { memo } from "react";
import { Position, type NodeProps } from "@xyflow/react";
import { CustomHandle } from "@/components/auth-canvas/custom-handle";
import { NODE_META } from "@/components/nodes/meta";
import { EditMarkdown } from "@/components/shared/edit-markdown";
import { RenderIf } from "@/components/shared/render-if";
import { toggleSkipped } from "@/lib/suggestion-review";
import { cn } from "@/lib/utils";
import type { GhostNode } from "./suggestion-previews";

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
        "group relative flex size-full flex-col rounded-3xl border border-dashed border-brand-solid/40 bg-white/70 p-2 transition-opacity motion-safe:animate-in motion-safe:fade-in-0",
        skipped && "opacity-40",
      )}
    >
      <CustomHandle type="target" position={Position.Left} isConnectable={false} />
      <div className="flex h-5 shrink-0 items-center gap-1 text-fg-secondary">
        <span className="flex size-5 shrink-0 items-center justify-center opacity-60">
          <meta.icon className="size-3.5" />
        </span>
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
      <div className="nowheel node-markdown mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-lg bg-background-2/70 p-2 text-fg-secondary [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <RenderIf condition={type === "document"}>
          <EditMarkdown markdown={content || "An empty document."} />
        </RenderIf>
        <RenderIf condition={type === "chat"}>
          <p className="text-body-sm text-fg-tertiary">A new chat.</p>
        </RenderIf>
      </div>
      <CustomHandle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
});
