"use client";

import { Keyboard } from "lucide-react";
import { CloseIcon } from "@/components/icons/close-icon";
import { getShortcutGroup } from "@/lib/shortcuts";
import { useStoredBoolean } from "@/lib/use-stored-boolean";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { ShortcutKeys } from "@/components/ui/shortcut-keys";
import { Tip } from "@/components/ui/tooltip";

/*
 * Canvas shortcut hints: a bottom-centre pill that teaches how to add
 * and connect nodes; "?" (or the keyboard button) opens the full list.
 * Dismissing it is remembered; a small keyboard button stays to bring it
 * back. The keys themselves are in use-canvas-keys.
 */

const ALL: { keys: React.ReactNode; label: string }[] = [
  ...getShortcutGroup("Canvas").map((s) => ({ keys: <ShortcutKeys shortcut={s} />, label: s.hint })),
  { keys: <Hint>Drag a handle</Hint>, label: "Connect it to another node, or drop it on empty canvas for a new chat" },
  { keys: <Hint>Drag a corner</Hint>, label: "Resize the selected node" },
  { keys: <Hint>Shift-click</Hint>, label: "Select several nodes. Shift-drag on empty canvas draws a box" },
  { keys: <Hint>Double-click</Hint>, label: "Rename a node" },
];

function Hint({ children }: { children: React.ReactNode }) {
  return <span className="text-caption-lg text-fg-secondary">{children}</span>;
}

export function CanvasShortcuts({
  expanded,
  onExpandedChange,
}: {
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
}) {
  const [visible, setVisible] = useStoredBoolean("mindmap:canvas-hints", true);

  if (!visible) {
    return (
      <Tip label={<>Shortcuts <span className="text-white/50">?</span></>} side="top">
        <button
          type="button"
          onClick={() => setVisible(true)}
          aria-label="Show canvas shortcuts"
          className="absolute bottom-4 left-1/2 z-10 flex size-8 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full bg-surface-container text-fg-tertiary shadow-default outline-none transition-colors hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Keyboard className="size-4" />
        </button>
      </Tip>
    );
  }

  return (
    <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2">
      {expanded && (
        <div role="dialog" aria-label="Canvas shortcuts" className="w-[440px] rounded-xl bg-surface-modal p-2 shadow-large">
          <p className="px-2 pt-1 pb-2 text-caption-lg font-medium text-fg-tertiary">Canvas shortcuts</p>
          <ul className="flex flex-col">
            {ALL.map((s) => (
              <li key={s.label} className="flex min-h-8 items-center gap-3 rounded-md px-2 py-1">
                <span className="flex w-24 shrink-0 justify-end">{s.keys}</span>
                <span className="text-body-sm text-fg-primary">{s.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex h-10 items-center gap-3 rounded-full bg-surface-container pr-1.5 pl-4 whitespace-nowrap text-body-sm text-fg-secondary shadow-default inset-ring-[0.5px] inset-ring-border-default">
        <span className="flex items-center gap-1.5">
          <Kbd>C</Kbd> Chat
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>D</Kbd> Document
        </span>
        <span className="hidden @2xl:inline">Drag a handle to connect</span>
        <span className="flex items-center gap-0.5">
          <Tip label={<>All shortcuts <span className="text-white/50">?</span></>} side="top">
            <button
              type="button"
              onClick={() => onExpandedChange(!expanded)}
              aria-expanded={expanded}
              aria-label="All shortcuts"
              className={cn(
                "flex size-7 cursor-pointer items-center justify-center rounded-full outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50",
                expanded && "bg-transparent-hover text-fg-primary",
              )}
            >
              <Keyboard className="size-4" />
            </button>
          </Tip>
          <button
            type="button"
            onClick={() => {
              onExpandedChange(false);
              setVisible(false);
            }}
            aria-label="Hide shortcuts"
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-fg-tertiary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <CloseIcon className="size-3.5" />
          </button>
        </span>
      </div>
    </div>
  );
}
