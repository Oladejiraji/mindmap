"use client";

import { useRouter } from "next/navigation";
import type { Doc, Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { routes } from "@/lib/routes";
import { AttachmentTile, type TileData } from "../attachment-tiles";

/**
 * The files attached to a sent message, as small tiles above it. Each is
 * a node on the canvas; clicking one shows it there. A file whose node
 * was deleted since isn't shown.
 */
export function MessageAttachments({ message }: { message: Doc<"messages"> }) {
  // The canvas already has this list, so it comes from the cache.
  const { data: nodes } = useAuthedConvexQuery(api.nodes.list, { projectId: message.projectId });
  const attached = (message.attachments ?? []).flatMap((id) => nodes?.find((n) => n._id === id) ?? []);
  if (attached.length === 0) return null;
  return (
    <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
      {attached.map((node) => (
        <MessageAttachment key={node._id} node={node} />
      ))}
    </div>
  );
}

function MessageAttachment({ node }: { node: Doc<"nodes"> }) {
  const router = useRouter();
  const type = node.data.type;
  const { data: url } = useAuthedConvexQuery(api.files.url, type === "image" ? { nodeId: node._id } : "skip");
  const { data: previewUrl } = useAuthedConvexQuery(
    api.files.previewUrl,
    type === "pdf" && node.data.previewStorageId ? { nodeId: node._id } : "skip",
  );
  const { data: document } = useAuthedConvexQuery(api.documents.get, type === "document" ? { nodeId: node._id } : "skip");
  if (type !== "image" && type !== "pdf" && type !== "document" && type !== "linkedDoc") return null;

  const tile: TileData = {
    key: node._id,
    kind: type,
    title: node.title,
    thumbnail: type === "image" ? (url ?? undefined) : type === "pdf" ? (previewUrl ?? undefined) : undefined,
    excerpt: document?.content.slice(0, 200),
    provider: node.data.type === "linkedDoc" ? node.data.provider : undefined,
    pageCount: node.data.type === "pdf" ? node.data.pageCount : undefined,
  };
  return (
    <AttachmentTile
      tile={tile}
      size="small"
      onOpen={() => router.push(routes.reveal(node.projectId, node._id as Id<"nodes">))}
    />
  );
}
