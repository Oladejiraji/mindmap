"use client";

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

  if (preview) return <DocumentPreview preview={preview} wide={mode === "focus"} />;

  if (mode === "focus") {
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto w-full max-w-175 px-6 py-10">
          <NodeDocumentEditor markdown={document.content} onSave={(content) => save({ nodeId: node._id, content })} />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto overscroll-contain px-1 pb-2">
      <NodeContent nodeId={node._id} content={document.content} />
    </div>
  );
}
