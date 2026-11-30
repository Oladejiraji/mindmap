"use client";

import { useCallback, useState } from "react";
import { useAction } from "convex/react";
import { RefreshCw } from "lucide-react";
import { api } from "@convex/api";
import { PROVIDERS } from "@convex-lib/integrations";
import { RenderIf } from "@/components/shared/render-if";
import { Skeleton } from "@/components/ui/skeleton";
import { Tip } from "@/components/ui/tooltip";
import { formatRelativeTime } from "@/lib/format-time";
import { showError } from "@/lib/toast";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { cn } from "@/lib/utils";
import type { NodeViewProps } from "./views";

/** How wide the provider draws its page, in CSS pixels: a US Letter page at 96dpi. */
const PAGE_WIDTH = 816;

/**
 * A linked doc (a Google Doc…), as the provider shows it: its own preview,
 * in an iframe, scaled down to the card and ignoring the pointer, so the
 * canvas still drags and zooms. Opening it goes to the provider (meta's
 * `opensAt`), not full screen; a link to it in focus still shows the
 * preview. Under it, when the chat's copy (what the AI reads, as markdown)
 * was last fetched, and a refresh button. If the last fetch failed, why.
 */
export function LinkedDocView({ node, mode }: NodeViewProps) {
  const { data: copy } = useAuthedConvexQuery(api.linkedDocs.get, { nodeId: node._id });
  const refresh = useAction(api.linkedDocs.refresh);
  const [refreshing, setRefreshing] = useState(false);
  // Bumped by refresh, to load the preview again too.
  const [loads, setLoads] = useState(0);
  if (node.data.type !== "linkedDoc") return null;
  const provider = PROVIDERS[node.data.provider];
  const previewUrl = provider.previewUrl(node.data.externalId);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh({ nodeId: node._id });
      setLoads((n) => n + 1);
    } catch (err) {
      showError(err, "Couldn't refresh it");
    } finally {
      setRefreshing(false);
    }
  };

  const bar = (
    <div className="flex shrink-0 items-center gap-1 px-3 py-1.5 text-caption-lg text-fg-tertiary">
      <Tip label="When the chat's copy was last fetched. It's fetched again before each reply." side="top">
        <span className="min-w-0 truncate">
          {provider.label}
          <RenderIf condition={!!copy?.fetchedAt}> · Synced {copy ? formatRelativeTime(copy.fetchedAt) : ""}</RenderIf>
        </span>
      </Tip>
      <Tip label="Refresh" side="top">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh"
          className="nodrag ml-auto flex size-6 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-component-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
        </button>
      </Tip>
    </div>
  );

  const problem = (
    <RenderIf condition={!!copy?.problem}>
      <p className="shrink-0 px-3 pb-1.5 text-caption-lg text-destructive">{copy?.problem}</p>
    </RenderIf>
  );

  if (mode === "focus") {
    return (
      <div className="flex h-full flex-col">
        <div className="relative min-h-0 flex-1">
          <Preview key={loads} src={previewUrl} title={node.title} />
        </div>
        <div className="mx-auto w-full max-w-175">
          {problem}
          {bar}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg bg-background shadow-node-inset">
      <ScaledPage key={loads} src={previewUrl} title={node.title} />
      {problem}
      {bar}
    </div>
  );
}

/** The provider's preview, filling its box, with a placeholder until it loads. */
function Preview({ src, title, className, style }: { src: string; title: string; className?: string; style?: React.CSSProperties }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <iframe
        src={src}
        title={title}
        onLoad={() => setLoaded(true)}
        className={cn("absolute inset-0 size-full border-0 bg-white", className)}
        style={style}
      />
      <RenderIf condition={!loaded}>
        <div aria-hidden className="absolute inset-0 flex flex-col gap-2 bg-background p-4">
          <Skeleton className="h-3 w-3/4 rounded bg-component-hover" />
          <Skeleton className="h-3 w-1/2 rounded bg-component-hover" />
        </div>
      </RenderIf>
    </>
  );
}

/**
 * The preview laid out at page width and zoomed to the card's width, so it
 * reads as the page in small. CSS zoom, not a transform: the browser draws
 * the page at its final size, so the text stays sharp rather than being
 * shrunk from a bigger picture. It ignores the pointer: the card drags and
 * opens as usual.
 */
function ScaledPage({ src, title }: { src: string; title: string }) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  // The card's own size (unaffected by the canvas's zoom), kept as it's resized.
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scale = box.width / PAGE_WIDTH;
  return (
    <div ref={measure} className="pointer-events-none relative min-h-0 flex-1 overflow-hidden">
      <RenderIf condition={box.width > 0}>
        <Preview
          src={src}
          title={title}
          className="inset-auto top-0 left-0"
          style={{ width: PAGE_WIDTH, height: box.height / scale, zoom: scale }}
        />
      </RenderIf>
    </div>
  );
}
