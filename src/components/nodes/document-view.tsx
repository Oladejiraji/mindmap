"use client";

import { memo } from "react";
import { BorderBeam } from "border-beam";
import { useMutation } from "convex/react";
import { api } from "@convex/api";
import { NodeContent } from "@/components/canvas/nodes/node-content";
import { useDocumentPreview } from "@/components/canvas/suggestion-previews";
import { NodeDocumentEditor } from "@/components/editor/node-document-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { DocumentPreview } from "./document-preview";
import type { NodeViewProps } from "./views";

/**
 * A document node. In its card: the document, which turns into a bare
 * editor on click. Full screen: the full editor, with its selection
 * toolbar. While a suggestion editing it is previewed, either way: the
 * document as it would be, read-only.
 */
export function DocumentView({ node, mode }: NodeViewProps) {
  const { data: document } = useAuthedConvexQuery(api.documents.get, { nodeId: node._id });
  const save = useMutation(api.documents.save);
  const preview = useDocumentPreview(node._id);

  if (!document) {
    return (
      <div aria-hidden className="flex flex-col gap-2 p-4">
        <Skeleton className="h-3 w-3/4 rounded bg-component-hover" />
        <Skeleton className="h-3 w-1/2 rounded bg-component-hover" />
      </div>
    );
  }

  if (mode === "focus") {
    if (preview) return <DocumentPreview preview={preview} wide />;
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto w-full max-w-175 px-6 py-10">
          <NodeDocumentEditor markdown={document.content} onSave={(content) => save({ nodeId: node._id, content })} />
        </div>
      </div>
    );
  }

  // In its card: the old leaf's grey inset box, in a faint border beam.
  return <InsetDocument nodeId={node._id} content={document.content} preview={preview} />;
}

/**
 * The document in the grey box it sits in on its card, in a border beam
 * at 20% strength. Memoized on what it shows: the beam sets state
 * whenever its children change, so new children on every render (a tidy
 * re-renders each card every frame) would loop.
 */
const InsetDocument = memo(function InsetDocument({
  nodeId,
  content,
  preview,
}: {
  nodeId: NodeViewProps["node"]["_id"];
  content: string;
  preview: ReturnType<typeof useDocumentPreview>;
}) {
  return (
    <BorderBeam theme="light" strength={0.2} className="h-full">
      <div className="h-full overflow-hidden rounded-lg bg-background-2 text-fg-primary shadow-default">
        {preview ? (
          <DocumentPreview preview={preview} />
        ) : (
          <div className="h-full overflow-y-auto overscroll-contain">
            <NodeContent nodeId={nodeId} content={content} />
          </div>
        )}
      </div>
    </BorderBeam>
  );
});
