"use client";

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import type { PaletteItem } from "@/lib/commands/palette-items";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { NodeContent } from "@/components/canvas/nodes/node-content";
import { NODE_META } from "@/components/nodes/meta";

/*
 * A look at the highlighted row, in a card beside the palette: a
 * document's opening, today. Other row types show nothing. It waits for
 * the highlight to rest, so skimming down the list doesn't fetch every
 * row, and keeps the last document up while the next one loads. Only
 * where there's room on the right; it takes no clicks.
 */

const WIDTH = 288;
const GAP = 12;
/** How long the highlight rests on a row before its preview is fetched. */
const REST_MS = 100;

type Previewable = { nodeId: Id<"nodes">; title: string; project: string };

/** What the row previews, if anything. */
function previewable(item: PaletteItem | undefined): Previewable | null {
  if (item?.kind !== "node" || item.node.type !== "document") return null;
  return { nodeId: item.node._id, title: item.node.title, project: item.node.project };
}

export function PalettePreview({
  item,
  rowId,
  popupRef,
  listRef,
}: {
  /** The highlighted row's item. */
  item: PaletteItem | undefined;
  /** The highlighted row's element id, to sit beside it. */
  rowId: string;
  popupRef: RefObject<HTMLElement | null>;
  listRef: RefObject<HTMLElement | null>;
}) {
  const target = previewable(item);
  const targetId = target?.nodeId ?? null;

  // The row the highlight has rested on.
  const [resting, setResting] = useState<Id<"nodes"> | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setResting(targetId), REST_MS);
    return () => clearTimeout(timer);
  }, [targetId]);

  const { data: doc } = useAuthedConvexQuery(
    api.documents.get,
    resting && resting === targetId ? { nodeId: resting } : "skip",
  );
  // The last document shown, kept while the next loads.
  const [shown, setShown] = useState<{ target: Previewable; content: string } | null>(null);
  if (
    doc &&
    target &&
    resting === target.nodeId &&
    (shown?.target.nodeId !== target.nodeId || shown.content !== doc.content)
  ) {
    setShown({ target, content: doc.content });
  }

  // Beside the highlighted row, clamped to the window. Measured from the
  // DOM, so again when the list scrolls or the window resizes.
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!targetId) return;
    const measure = () => {
      const popup = popupRef.current?.getBoundingClientRect();
      const row = document.getElementById(rowId)?.getBoundingClientRect();
      if (!popup || !row) return setPlace(null);
      const left = popup.right + GAP;
      // No room on the right: no preview.
      if (left + WIDTH > window.innerWidth - 16) return setPlace(null);
      const top = Math.max(popup.top, Math.min(row.top - 8, window.innerHeight - 320));
      setPlace({ top, left });
    };
    measure();
    const list = listRef.current;
    list?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      list?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [targetId, rowId, popupRef, listRef]);

  if (!target || !place || !shown) return null;
  const Icon = NODE_META.document.icon;

  return (
    <div
      aria-hidden
      style={{ top: place.top, left: place.left, width: WIDTH }}
      className="pointer-events-none fixed z-50 corner-squircle rounded-3xl bg-surface-modal p-1.5 shadow-large transition-[top] duration-150 ease-out motion-safe:animate-blur-in"
    >
      <div className="relative h-56 overflow-hidden rounded-[18px] bg-background shadow-border">
        <div className="px-3 pt-3">
          <p className="truncate text-body-sm font-semibold text-fg-primary">{shown.target.title}</p>
        </div>
        <div className="text-fg-secondary">
          <NodeContent content={shown.content} />
        </div>
        {/* The page runs on past the card. */}
        <div className="absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-background to-transparent" />
      </div>
      <p className="flex items-center gap-1.5 px-2 pt-2 pb-0.5 text-caption-lg text-fg-tertiary">
        <Icon className="size-3.5 shrink-0" />
        <span className="truncate">Document · {shown.target.project}</span>
      </p>
    </div>
  );
}
