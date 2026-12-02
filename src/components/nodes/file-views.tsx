"use client";

import { PdfIcon } from "@/components/icons/pdf-icon";
import { api } from "@convex/api";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import type { NodeViewProps } from "./views";

/*
 * Image and PDF nodes. The file is in Convex storage and loads from its
 * URL (files.url). In its card, an image fills the card and a PDF shows
 * its first page (an image made when it was added); full screen, the
 * image is shown whole and the PDF in the browser's own viewer.
 */

/** The file's URL, while it loads, and once it's there. */
function useFileUrl(node: NodeViewProps["node"]) {
  const { data: url } = useAuthedConvexQuery(api.files.url, {
    nodeId: node._id,
  });
  return url;
}

export function ImageView({ node, mode }: NodeViewProps) {
  const url = useFileUrl(node);
  if (!url)
    return <Skeleton className="size-full rounded-lg bg-component-hover" />;

  if (mode === "focus") {
    return (
      <div className="flex size-full items-center justify-center p-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- a stored file of any size; next/image needs known hosts and sizes */}
        <img
          src={url}
          alt={node.title}
          className="max-h-full max-w-full rounded-lg object-contain shadow-default"
        />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- as above
    <img
      src={url}
      alt={node.title}
      draggable={false}
      className="size-full rounded-lg object-cover"
    />
  );
}

export function PdfView({ node, mode }: NodeViewProps) {
  if (mode === "focus") return <PdfFile node={node} />;
  return <PdfCard node={node} />;
}

/** Full screen: the PDF in the browser's own viewer. */
function PdfFile({ node }: Pick<NodeViewProps, "node">) {
  const url = useFileUrl(node);
  if (!url)
    return (
      <Skeleton className="m-6 h-[calc(100%-3rem)] rounded-lg bg-component-hover" />
    );
  return <iframe src={url} title={node.title} className="size-full border-0" />;
}

/**
 * In its card: the first page, with how many pages it has. A PDF added
 * before previews existed, or one pdf.js couldn't read, shows an icon
 * and its size instead.
 */
function PdfCard({ node }: Pick<NodeViewProps, "node">) {
  const data = node.data.type === "pdf" ? node.data : null;
  const hasPreview = !!data?.previewStorageId;
  const { data: previewUrl } = useAuthedConvexQuery(
    api.files.previewUrl,
    hasPreview ? { nodeId: node._id } : "skip",
  );
  const pages = data?.pageCount;
  const facts = pages
    ? `${pages} ${pages === 1 ? "page" : "pages"}`
    : `PDF · ${formatBytes(data?.bytes ?? 0)}`;

  if (!hasPreview) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg bg-background-2 text-fg-secondary">
        <PdfIcon className="size-8" />
        <span className="text-caption-lg text-fg-tertiary">{facts}</span>
      </div>
    );
  }
  return (
    <div className="relative h-full overflow-hidden rounded-lg bg-white shadow-border">
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a stored file; next/image needs known hosts and sizes
        <img
          src={previewUrl}
          alt={`First page of ${node.title}`}
          draggable={false}
          className="size-full object-cover object-top"
        />
      ) : (
        <Skeleton className="size-full bg-component-hover" />
      )}
      <span className="absolute bottom-2 left-2 rounded-md bg-foreground/70 px-1.5 py-0.5 text-caption-base font-medium text-background">
        {facts}
      </span>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
