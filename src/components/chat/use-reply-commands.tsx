"use client";

import { useMutation } from "convex/react";
import { RotateCcw, Square } from "lucide-react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { useCommands } from "@/lib/commands/registry";
import { handleError } from "@/lib/handle-error";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";

/**
 * Stop the reply being written in a node's chat, or try a failed one
 * again: the same as the composer's Stop and the reply's Try again.
 */
export function useReplyCommands({ nodeId, enabled }: { nodeId: Id<"nodes">; enabled: boolean }) {
  const { data: messages } = useAuthedConvexQuery(api.messages.listByNode, enabled ? { nodeId } : "skip");
  const stopReply = useMutation(api.chat.stop);
  const retryReply = useMutation(api.chat.retry);

  useCommands("node-chat", () => {
    if (!enabled || !messages) return [];
    const last = messages.at(-1);
    if (messages.some((m) => m.isStreaming)) {
      return [
        {
          id: "reply:stop",
          title: "Stop reply",
          keywords: ["cancel", "halt"],
          icon: <Square />,
          run: () => stopReply({ nodeId }).catch((err) => handleError(err, "Couldn't stop the reply")),
        },
      ];
    }
    // Like the reply's own button: only the last reply, and only if it failed.
    if (last?.role === "assistant" && last.interrupted === "failed") {
      return [
        {
          id: "reply:retry",
          title: "Try reply again",
          keywords: ["retry", "failed", "error"],
          icon: <RotateCcw />,
          run: () => retryReply({ nodeId }).catch((err) => handleError(err, "Couldn't try again")),
        },
      ];
    }
    return [];
  });
}
