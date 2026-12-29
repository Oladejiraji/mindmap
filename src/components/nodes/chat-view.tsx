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
  const {
    data: messages,
    error,
    refetch,
  } = useAuthedConvexQuery(api.messages.listByNode, { nodeId: node._id });
  const turnKey = messages
    ? (messages.findLast((m) => m.role === "user")?._id ?? "none")
    : undefined;
  // What it reads, for the steps above each reply. The canvas already has
  // both lists, so these come from the cache.
  const { data: nodes } = useAuthedConvexQuery(api.nodes.list, {
    projectId: node.projectId,
  });
  const { data: edges } = useAuthedConvexQuery(api.edges.list, {
    projectId: node.projectId,
  });
  const reads = useMemo(() => {
    if (!nodes || !edges) return [];
    const titles = new Map(nodes.map((n) => [n._id, n.title]));
    const graph = nodes.map((n) => ({
      _id: n._id,
      groupId: n.groupId,
      isGroup: n.data.type === "group",
    }));
    return upstreamNodes(graph, edges, node._id).map(
      (id) => titles.get(id) ?? "",
    );
  }, [nodes, edges, node._id]);
  // Stop and Try again in the palette: one chat at a time, the one in focus.
  useReplyCommands({ nodeId: node._id, enabled: mode === "focus" });
  const composer = (
    // Keyed by the chat: its attachments are nodes connected into it, so they mustn't carry over to another.
    <NodeComposer
      key={node._id}
      nodeId={node._id}
      projectId={node.projectId}
      disabled={!!error}
      className={mode === "focus" ? "px-2 pt-3 pb-2" : undefined}
    />
  );
  const conversation = error ? (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-body-sm text-fg-secondary">
        Couldn&apos;t load this conversation.
      </p>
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
    // Selectable: on the canvas, React Flow turns text selection off in its nodes.
    <div
      className={cn(
        "flex flex-1 flex-col select-text [&_[data-role=assistant]]:px-3",
        mode === "focus"
          ? "mx-auto w-full max-w-175 px-2 py-6 [--turn-offset:48px]"
          : "w-full px-1 py-2 [--turn-offset:16px]",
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
  );

  // Full screen: a page, the composer under the conversation.
  if (mode === "focus") {
    return (
      <ChatScroller
        conversationKey={node._id}
        turnKey={turnKey}
        footer={<div className="mx-auto w-full max-w-175">{composer}</div>}
      >
        {conversation}
      </ChatScroller>
    );
  }

  // In its card: the conversation in the old leaf's grey inset box, the
  // composer under it on the card.
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="min-h-0 flex-1 overflow-hidden rounded-lg bg-background-2 text-fg-primary shadow-default">
        <ChatScroller
          conversationKey={node._id}
          turnKey={turnKey}
          footer={null}
          fade="compact"
        >
          {conversation}
        </ChatScroller>
      </div>
      {composer}
    </div>
  );
}
