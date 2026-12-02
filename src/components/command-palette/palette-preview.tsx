"use client";

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { PROVIDERS } from "@convex-lib/integrations";
import type { PaletteItem } from "@/lib/commands/palette-items";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { NodeContent } from "@/components/canvas/nodes/node-content";
import { nodeMeta } from "@/components/nodes/meta";
import { PageThumbnail } from "@/components/nodes/linked-doc-view";
import { PROVIDER_ICONS } from "@/components/integrations/provider-icons";

/*
 * A look at the highlighted row, in a card beside the palette: a
 * document's opening, a linked doc's first page (the provider's
 * thumbnail, as on its card), an image, or a PDF's first page. Other row types show nothing. It waits for
 * the highlight to rest, so skimming down the list doesn't fetch every
 * row, and keeps the last document up while the next one loads. Only
 * where there's room on the right; it takes no clicks.
 */

const WIDTH = 288;
const GAP = 12;
/** How long the highlight rests on a row before its preview is fetched. */
const REST_MS = 100;

type Previewable = {
  nodeId: Id<"nodes">;
  title: string;
  project: string;
  /** For its icon and label. */
  data: Extract<PaletteItem, { kind: "node" }>["node"]["data"];
};

/** The node types with a preview. */
const PREVIEWED = new Set(["document", "linkedDoc", "image", "pdf"]);

/** What the row previews, if anything. */
function previewable(item: PaletteItem | undefined): Previewable | null {
  if (item?.kind !== "node" || !PREVIEWED.has(item.node.type)) return null;
  return { nodeId: item.node._id, title: item.node.title, project: item.node.project, data: item.node.data };
}

/** What the card shows: a document's text, a picture, or a provider's page. */
type Body =
  | { kind: "text"; content: string }
  | { kind: "picture"; url: string; crop: "fit" | "top" }
  | { kind: "page"; src: string; provider: keyof typeof PROVIDERS };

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

  const rested = resting && resting === targetId ? { nodeId: resting } : null;
  const data = target?.data;
  const { data: written } = useAuthedConvexQuery(api.documents.get, rested && data?.type === "document" ? rested : "skip");
  const { data: imageUrl } = useAuthedConvexQuery(api.files.url, rested && data?.type === "image" ? rested : "skip");
  const { data: pageUrl } = useAuthedConvexQuery(
    api.files.previewUrl,
    rested && data?.type === "pdf" && data.previewStorageId ? rested : "skip",
  );
  // What the rested row shows, once it's loaded. A PDF without a preview shows nothing.
  const ready: Body | null = !rested
    ? null
    : data?.type === "document" && written
      ? { kind: "text", content: written.content }
      : data?.type === "linkedDoc"
        ? { kind: "page", src: PROVIDERS[data.provider].thumbnailUrl(data.externalId), provider: data.provider }
        : data?.type === "image" && imageUrl
          ? { kind: "picture", url: imageUrl, crop: "fit" }
          : data?.type === "pdf" && pageUrl
            ? { kind: "picture", url: pageUrl, crop: "top" }
            : null;
  // The last row shown, kept while the next loads.
  const [shown, setShown] = useState<{ target: Previewable; body: Body } | null>(null);
  if (
    ready &&
    target &&
    (shown?.target.nodeId !== target.nodeId || JSON.stringify(shown.body) !== JSON.stringify(ready))
  ) {
    setShown({ target, body: ready });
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
  const meta = nodeMeta(shown.target);
  const Icon = meta.icon;

  return (
    <div
      aria-hidden
      style={{ top: place.top, left: place.left, width: WIDTH }}
      className="pointer-events-none fixed z-50 corner-squircle rounded-3xl bg-surface-modal p-1.5 shadow-large transition-[top] duration-150 ease-out motion-safe:animate-blur-in"
    >
      <div className="relative flex h-56 flex-col overflow-hidden rounded-[18px] bg-background shadow-border">
        <PreviewBody body={shown.body} title={shown.target.title} />
      </div>
      <p className="flex items-center gap-1.5 px-2 pt-2 pb-0.5 text-caption-lg text-fg-tertiary">
        <Icon className="size-3.5 shrink-0" />
        <span className="truncate">{meta.label} · {shown.target.project}</span>
      </p>
    </div>
  );
}

function PreviewBody({ body, title }: { body: Body; title: string }) {
  switch (body.kind) {
    case "text":
      return (
        <>
          <div className="px-3 pt-3">
            <p className="truncate text-body-sm font-semibold text-fg-primary">{title}</p>
          </div>
          <div className="text-fg-secondary">
            <NodeContent content={body.content} />
          </div>
          {/* The page runs on past the card. */}
          <div className="absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-background to-transparent" />
        </>
      );
    case "picture":
      return (
        // eslint-disable-next-line @next/next/no-img-element -- a stored file; next/image needs known hosts and sizes
        <img
          src={body.url}
          alt={title}
          className={body.crop === "top" ? "size-full bg-white object-cover object-top" : "size-full object-contain p-2"}
        />
      );
    case "page":
      return <PageThumbnail src={body.src} title={title} icon={PROVIDER_ICONS[body.provider]} />;
  }
}
