"use client";

import { createContext, useContext, useMemo } from "react";
import type { Edge as FlowEdge, Node as FlowNode } from "@xyflow/react";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { NODE_META } from "@/components/nodes/meta";
import { isPreviewed, skippedChanges, useSuggestionReview } from "@/lib/suggestion-review";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";

/*
 * Waiting suggestions shown on the canvas before they're answered: new
 * nodes as ghosts where they'll go, new connections as dashed lines, and
 * each edited document as it would be. Only suggestions being previewed;
 * a change left out shows as it is now (a ghost faded, a document as is).
 */

type Pending = FunctionReturnType<typeof api.suggestions.pendingByProject>[number];
export type DocumentPreview = { suggestionId: Id<"suggestions">; preview: Pending["edits"][number]["preview"] };

export type GhostNode = FlowNode<
  {
    suggestionId: Id<"suggestions">;
    /** Its index in the suggestion's changes, to skip it. */
    index: number;
    type: "chat" | "document";
    title: string;
    content: string;
    skipped: boolean;
  },
  "ghost"
>;

const ghostId = (suggestionId: string, ref: string) => `ghost:${suggestionId}:${ref}`;

export function useSuggestionPreviews(projectId: Id<"projects">) {
  const { data: pending } = useAuthedConvexQuery(api.suggestions.pendingByProject, { projectId });
  const review = useSuggestionReview();

  return useMemo(() => {
    const ghosts: GhostNode[] = [];
    const edges: FlowEdge[] = [];
    const documents = new Map<string, DocumentPreview>();
    for (const suggestion of pending ?? []) {
      if (!isPreviewed(review, suggestion.suggestionId)) continue;
      const skipped = skippedChanges(review, suggestion.suggestionId);
      const dropped = new Set(suggestion.creates.filter((c) => skipped.has(c.index)).map((c) => c.ref));
      for (const create of suggestion.creates) {
        ghosts.push({
          id: ghostId(suggestion.suggestionId, create.ref),
          type: "ghost",
          position: create.position,
          ...NODE_META[create.type].defaultSize,
          draggable: false,
          selectable: false,
          connectable: false,
          data: {
            suggestionId: suggestion.suggestionId,
            index: create.index,
            type: create.type,
            title: create.title,
            content: create.content,
            skipped: skipped.has(create.index),
          },
        });
      }
      const end = (ref: Pending["connects"][number]["from"]) =>
        "node" in ref ? ref.node : ghostId(suggestion.suggestionId, ref.ref);
      for (const connect of suggestion.connects) {
        const usesDropped = [connect.from, connect.to].some((r) => "ref" in r && dropped.has(r.ref));
        if (skipped.has(connect.index) || usesDropped) continue;
        edges.push({
          id: `ghost-edge:${suggestion.suggestionId}:${connect.index}`,
          source: end(connect.from),
          target: end(connect.to),
          type: "smoothstep",
          selectable: false,
          style: { strokeDasharray: "4 4", opacity: 0.5 },
        });
      }
      for (const edit of suggestion.edits) {
        if (!skipped.has(edit.index)) {
          documents.set(edit.nodeId, { suggestionId: suggestion.suggestionId, preview: edit.preview });
        }
      }
    }
    // The chats with changes waiting, previewed or not.
    const waiting = new Set<string>((pending ?? []).map((suggestion) => suggestion.nodeId));
    return { ghosts, edges, documents, waiting };
  }, [pending, review]);
}

const DocumentPreviewsContext = createContext<ReadonlyMap<string, DocumentPreview>>(new Map());

export const DocumentPreviewsProvider = DocumentPreviewsContext.Provider;

/** The suggested version of a document, while a suggestion editing it is previewed. */
export function useDocumentPreview(nodeId: Id<"nodes">): DocumentPreview | undefined {
  return useContext(DocumentPreviewsContext).get(nodeId);
}
