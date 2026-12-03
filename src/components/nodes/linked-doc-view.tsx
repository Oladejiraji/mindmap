"use client";

import { useState, type ComponentType, type SVGProps } from "react";
import { useAction } from "convex/react";
import { RefreshCw } from "lucide-react";
import { api } from "@convex/api";
import { PROVIDERS } from "@convex-lib/integrations";
import { ConnectStatus } from "@/components/connections/connect-card";
import { PROVIDER_ICONS } from "@/components/integrations/provider-icons";
import { RenderIf } from "@/components/shared/render-if";
import { Skeleton } from "@/components/ui/skeleton";
import { Tip } from "@/components/ui/tooltip";
import { formatRelativeTime } from "@/lib/format-time";
import { showError } from "@/lib/toast";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { cn } from "@/lib/utils";
import type { NodeViewProps } from "./views";

/**
 * A linked doc (a Google Doc…), as the provider shows it: in its card, a
 * picture of its first page (the provider's thumbnail). Opening it goes
 * to the provider (meta's `opensAt`), not full screen; a link to it in
 * focus shows the provider's live preview. Under it, when the chat's copy (what the AI reads, as markdown)
 * was last fetched, and a refresh button. If the last fetch failed, why;
 * for a private doc, to its owner, a button to connect the service that
 * reads it (connect-card).
 */
export function LinkedDocView({ node, mode }: NodeViewProps) {
  const { data: copy } = useAuthedConvexQuery(api.linkedDocs.get, {
    nodeId: node._id,
  });
  const refresh = useAction(api.linkedDocs.refresh);
  const [refreshing, setRefreshing] = useState(false);
  // Bumped by refresh, to load the preview again too.
  const [loads, setLoads] = useState(0);
  if (node.data.type !== "linkedDoc") return null;
  const provider = PROVIDERS[node.data.provider];
  const previewUrl = provider.previewUrl(node.data.externalId);
  // Changes only when the doc's text does, so its picture is fetched again then, not on every sync.
  const version = copy ? hashOf(copy.content) : undefined;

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

  // Only its owner gets `needs`: anyone else sees why it couldn't be read.
  const needs = copy?.needs ?? null;
  const ProviderIcon = PROVIDER_ICONS[node.data.provider];
  // Never read: nothing to show but why.
  const unread = copy ? !copy.content.trim() : null;

  // Its header already says what it is: the footer is where things stand, and refresh.
  const bar = (
    <div className="flex h-9 shrink-0 items-center gap-1 px-3 text-caption-lg text-fg-tertiary">
      <RenderIf condition={!!copy?.fetchedAt && !needs && !copy?.problem}>
        <Tip label="When the chat's copy was last fetched. It's fetched again before each reply." side="top">
          <span className="min-w-0 truncate">Synced {copy ? formatRelativeTime(copy.fetchedAt) : ""}</span>
        </Tip>
      </RenderIf>
      {/* Read before, but not this time: the copy from before stays, and says so. */}
      <RenderIf condition={!!copy?.problem && !needs && unread === false}>
        <Tip label={copy?.problem ?? ""} side="top">
          <span className="min-w-0 truncate text-destructive">Couldn&rsquo;t refresh</span>
        </Tip>
      </RenderIf>
      <Tip label="Refresh" side="top">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh"
          className="nodrag ml-auto flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-component-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
        </button>
      </Tip>
    </div>
  );

  const problem = (
    <RenderIf condition={!!copy?.problem && !needs}>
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
      {needs ? (
        // Can't be read until its owner acts: its mark, and under it what's wrong and the fix.
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background">
          <ProviderIcon className="size-8" />
          <ConnectStatus needs={needs} />
        </div>
      ) : copy?.problem && unread ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background">
          <ProviderIcon className="size-8" />
          <span className="flex max-w-full flex-col items-center gap-0.5 px-4 text-center">
            <span className="text-body-sm font-medium text-fg-primary">Can&rsquo;t be read</span>
            <span className="line-clamp-3 text-caption-lg text-fg-tertiary">{copy.problem}</span>
          </span>
        </div>
      ) : copy ? (
        <PageThumbnail
          key={version}
          src={provider.thumbnailUrl(node.data.externalId, version)}
          title={node.title}
          icon={PROVIDER_ICONS[node.data.provider]}
        />
      ) : (
        <div aria-hidden className="flex min-h-0 flex-1 flex-col gap-2 p-4">
          <Skeleton className="h-3 w-3/4 rounded bg-component-hover" />
          <Skeleton className="h-3 w-1/2 rounded bg-component-hover" />
        </div>
      )}
      {bar}
    </div>
  );
}

/** The provider's preview, filling its box, with a placeholder until it loads. */
function Preview({
  src,
  title,
  className,
  style,
}: {
  src: string;
  title: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <iframe
        src={src}
        title={title}
        onLoad={() => setLoaded(true)}
        className={cn(
          "absolute inset-0 size-full border-0 bg-white",
          className,
        )}
        style={style}
      />
      <RenderIf condition={!loaded}>
        <div
          aria-hidden
          className="absolute inset-0 flex flex-col gap-2 bg-background p-4"
        >
          <Skeleton className="h-3 w-3/4 rounded bg-component-hover" />
          <Skeleton className="h-3 w-1/2 rounded bg-component-hover" />
        </div>
      </RenderIf>
    </>
  );
}

/**
 * A picture of the page's first page, filling the box from the top: the
 * provider's thumbnail, an image, so the browser caches it. A placeholder
 * until it loads; the provider's mark if it can't (the doc went private).
 */
export function PageThumbnail({
  src,
  title,
  icon: Icon,
}: {
  src: string;
  title: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">(
    "loading",
  );
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
      <RenderIf condition={state !== "failed"}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the provider's image; next/image needs known hosts and sizes */}
        <img
          src={src}
          alt={title}
          draggable={false}
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
          className="size-full object-cover object-top"
        />
      </RenderIf>
      <RenderIf condition={state === "loading"}>
        <div
          aria-hidden
          className="absolute inset-0 flex flex-col gap-2 bg-background p-4"
        >
          <Skeleton className="h-3 w-3/4 rounded bg-component-hover" />
          <Skeleton className="h-3 w-1/2 rounded bg-component-hover" />
        </div>
      </RenderIf>
      <RenderIf condition={state === "failed"}>
        <div className="flex size-full items-center justify-center bg-background">
          <Icon className="size-8" />
        </div>
      </RenderIf>
    </div>
  );
}

/** A short hash of a string, to tell versions of a doc apart. */
function hashOf(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++)
    hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
  return hash >>> 0;
}
