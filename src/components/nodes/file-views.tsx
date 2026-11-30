"use client";

import { api } from "@convex/api";
import { FileText } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import type { NodeViewProps } from "./views";

/*
 * Image and PDF nodes. The file is in Convex storage and loads from its
 * URL (files.url). In its card, an image fills the card and a PDF shows
 * what it is; full screen, the image is shown whole and the PDF in the
 * browser's own viewer.
 */

/** The file's URL, while it loads, and once it's there. */
function useFileUrl(node: NodeViewProps["node"]) {
  const { data: url } = useAuthedConvexQuery(api.files.url, { nodeId: node._id });
  return url;
}

export function ImageView({ node, mode }: NodeViewProps) {
  const url = useFileUrl(node);
  if (!url) return <Skeleton className="size-full rounded-lg bg-component-hover" />;

  if (mode === "focus") {
    return (
      <div className="flex size-full items-center justify-center p-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- a stored file of any size; next/image needs known hosts and sizes */}
        <img src={url} alt={node.title} className="max-h-full max-w-full rounded-lg object-contain shadow-default" />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- as above
    <img src={url} alt={node.title} draggable={false} className="size-full rounded-lg object-cover" />
  );
}

export function PdfView({ node, mode }: NodeViewProps) {
  const url = useFileUrl(node);
  const bytes = node.data.type === "pdf" ? node.data.bytes : 0;

  if (mode === "focus") {
    if (!url) return <Skeleton className="m-6 h-[calc(100%-3rem)] rounded-lg bg-component-hover" />;
    return <iframe src={url} title={node.title} className="size-full border-0" />;
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg bg-background-2 text-fg-secondary">
      <FileText className="size-8 text-fg-tertiary" strokeWidth={1.5} />
      <span className="text-caption-lg text-fg-tertiary">PDF · {formatBytes(bytes)}</span>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
