"use client";

import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import type { Doc } from "@convex/dataModel";
import { nodeMeta } from "@/components/nodes/meta";
import { NODE_VIEWS } from "@/components/nodes/views";
import { Kbd } from "@/components/ui/kbd";
import { Tip } from "@/components/ui/tooltip";
import { useCommands } from "@/lib/commands/registry";
import { useCanvasActions } from "./canvas-actions";
import { NodeTitle } from "./nodes/node-title";

/**
 * A node full screen, for when you don't want distractions: the same view
 * as its card, over the canvas (which stays as it was underneath). Esc,
 * the back arrow or the browser's back button leave it.
 */
export function FocusView({ node, onLeave }: { node: Doc<"nodes">; onLeave: () => void }) {
  const actions = useCanvasActions();
  const meta = nodeMeta(node);
  const View = node.data.type === "group" ? null : NODE_VIEWS[node.data.type];

  // Esc from anywhere in focus, except where it already means something:
  // typing, or a menu or dialog that closes on it. A browser key listener.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      if (el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName ?? "")) {
        el?.blur();
        return;
      }
      if (el?.closest("[role=menu], [role=dialog], [role=listbox]")) return;
      onLeave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onLeave]);

  useCommands("node", () => [
    {
      id: "focus:leave",
      title: "Back to canvas",
      group: "navigation",
      keywords: ["exit", "close", "focus"],
      icon: <ArrowLeft />,
      shortcut: "leave-focus",
      run: onLeave,
    },
  ]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 px-3">
        <Tip label={<>Back to canvas <Kbd>Esc</Kbd></>} side="bottom">
          <button
            type="button"
            onClick={onLeave}
            aria-label="Back to canvas"
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-fg-secondary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-4" />
          </button>
        </Tip>
        <meta.icon className="size-4 shrink-0 text-fg-tertiary" />
        <NodeTitle
          id={node._id}
          title={node.title}
          onRename={(_, title) => actions.rename(node._id, title)}
          className="text-fg-primary focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>
      <div className="min-h-0 flex-1">{View && <View node={node} mode="focus" />}</div>
    </div>
  );
}
