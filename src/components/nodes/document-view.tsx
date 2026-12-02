"use client";

import { useMutation } from "convex/react";
import { api } from "@convex/api";
import { NodeContent } from "@/components/canvas/nodes/node-content";
import { useDocumentPreview } from "@/components/canvas/suggestion-previews";
import { NodeDocumentEditor } from "@/components/editor/node-document-editor";
import { RenderIf } from "@/components/shared/render-if";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { DocumentImport } from "./document-import";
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
          <RenderIf condition={!document.content.trim()}>
            <DocumentImport nodeId={node._id} />
          </RenderIf>
        </div>
      </div>
    );
  }

  // In its blue card: the old parent node's darker inset box, light text on blue.
  return (
    <div className="h-full overflow-hidden rounded-lg bg-ring text-background shadow-node-inset">
      {preview ? (
        <DocumentPreview preview={preview} onBrand />
      ) : (
        <div className="h-full overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <NodeContent nodeId={node._id} content={document.content} editorTheme="dark" />
          <RenderIf condition={!document.content.trim()}>
            <DocumentImport nodeId={node._id} onBrand />
          </RenderIf>
        </div>
      )}
    </div>
  );
}
