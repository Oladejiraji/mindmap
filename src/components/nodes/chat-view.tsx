"use client";

import { useMemo } from "react";
import { api } from "@convex/api";
import { ChatScroller } from "@/components/chat/chat-scroller";
import { NodeConversation } from "@/components/chat/conversation";
import { NodeComposer } from "@/components/chat/node-composer";
import { useReplyCommands } from "@/components/chat/use-reply-commands";
import { upstreamNodes } from "@/lib/graph";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { cn } from "@/lib/utils";
import type { NodeViewProps } from "./views";

/** A chat node: its conversation and a composer, in its card or full screen. */
export function ChatView({ node, mode }: NodeViewProps) {
  const { data: messages, error, refetch } = useAuthedConvexQuery(api.messages.listByNode, { nodeId: node._id });
  const turnKey = messages ? (messages.findLast((m) => m.role === "user")?._id ?? "none") : undefined;
  // What it reads, for the steps above each reply. The canvas already has
  // both lists, so these come from the cache.
  const { data: nodes } = useAuthedConvexQuery(api.nodes.list, { projectId: node.projectId });
  const { data: edges } = useAuthedConvexQuery(api.edges.list, { projectId: node.projectId });
  const reads = useMemo(() => {
    if (!nodes || !edges) return [];
    const titles = new Map(nodes.map((n) => [n._id, n.title]));
    const graph = nodes.map((n) => ({ _id: n._id, groupId: n.groupId, isGroup: n.data.type === "group" }));
    return upstreamNodes(graph, edges, node._id).map((id) => titles.get(id) ?? "");
  }, [nodes, edges, node._id]);
  // Stop and Try again in the palette: one chat at a time, the one in focus.
  useReplyCommands({ nodeId: node._id, enabled: mode === "focus" });
  // Full screen reads like a page; in a card, everything sits closer to the edges.
  const column = mode === "focus" ? "mx-auto w-full max-w-175" : "w-full";

  return (
    <ChatScroller
      conversationKey={node._id}
      turnKey={turnKey}
      footer={
        <div className={column}>
          <NodeComposer nodeId={node._id} disabled={!!error} className={mode === "focus" ? "px-2 pt-3 pb-2" : "p-2"} />
        </div>
      }
    >
      {error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-body-sm text-fg-secondary">Couldn&apos;t load this conversation.</p>
          <button
            onClick={() => void refetch()}
            className="text-body-sm font-medium text-fg-primary underline-offset-4 hover:underline"
          >
            Try again
          </button>
        </div>
      ) : (
        // Your bubbles to the composer's edge, replies (plain text) to its
        // text. --turn-offset: the space kept above and below the turn.
        <div
          className={cn(
            column,
            "flex flex-1 flex-col [&_[data-role=assistant]]:px-3",
            mode === "focus" ? "px-2 py-6 [--turn-offset:48px]" : "px-2 py-3 [--turn-offset:24px]",
          )}
        >
          <NodeConversation
            nodeId={node._id}
            reads={reads}
            live
            empty={
              <div className="flex flex-1 items-center justify-center px-4 text-center">
                <p className="text-body-sm text-fg-tertiary">No messages yet.</p>
              </div>
            }
          />
        </div>
      )}
    </ChatScroller>
  );
}
