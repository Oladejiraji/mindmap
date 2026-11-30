import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/** One turn of a conversation, as the AI reads it. */
export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
  messageId: Id<"messages">;
  /** Files attached to a user message in the composer. */
  attachments?: Id<"nodes">[];
};

const MAX_MESSAGES = 500;

/**
 * A node's thread as the AI reads it, oldest first: in its own replies,
 * and when a chat downstream reads it. Left out: the reply being written,
 * failed replies (an error isn't something the AI said), and empty ones (a
 * reply stopped before its first word). Stopped replies stay in.
 */
export async function chatTurns(ctx: QueryCtx, nodeId: Id<"nodes">): Promise<ChatTurn[]> {
  const chat = await ctx.db
    .query("chats")
    .withIndex("by_nodeId", (q) => q.eq("nodeId", nodeId))
    .unique();
  if (!chat) return [];
  const messages = await ctx.db
    .query("messages")
    .withIndex("by_chatId_and_index", (q) => q.eq("chatId", chat._id))
    .take(MAX_MESSAGES);
  return messages
    .filter((m) => !m.isStreaming && m.interrupted !== "failed" && m.content.trim())
    .map((m) => ({
      role: m.role,
      content: m.content,
      messageId: m._id,
      ...(m.attachments?.length && { attachments: m.attachments }),
    }));
}
