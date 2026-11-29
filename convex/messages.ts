import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireNode } from "./lib/access";
import { userQuery } from "./lib/functions";
import { countReply } from "./lib/replying";

/*
 * Messages are written by chat.ts (send, retry, stop) and by the reply
 * job (internal.chat.respond) through the internal mutations below. The
 * browser has no direct way to write one. Append-only: a finished message
 * is never edited or deleted.
 *
 * A reply's life: chat.send inserts it empty with isStreaming, the job
 * patches its text as it streams, and it's closed exactly once, by
 * whichever comes first:
 *   - the job finishing (finishStreamingMessage), possibly as failed
 *   - the user stopping it (chat.stop)
 *   - the timeout (expireReply), if the job died without closing it
 * Once closed, later writes from the job are ignored: the patch mutations
 * tell it the reply is closed, so it stops streaming.
 */

const MAX_MESSAGES = 500;

/** The node's thread, oldest first. Empty if it has none. */
export const listByNode = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    await requireNode(ctx, args.nodeId);
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", args.nodeId))
      .unique();
    if (!chat) return [];
    return await ctx.db
      .query("messages")
      .withIndex("by_chatId_and_index", (q) => q.eq("chatId", chat._id))
      .take(MAX_MESSAGES);
  },
});

/** Saves the reply text so far. `closed` means the reply was stopped or timed out: stop streaming. */
export const patchStreamingContent = internalMutation({
  args: { messageId: v.id("messages"), content: v.string() },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    await ctx.db.patch(args.messageId, { content: args.content });
    return { closed: false };
  },
});

/** Closes a reply with its final text. Does nothing if it was already closed (stopped or timed out). */
export const finishStreamingMessage = internalMutation({
  args: {
    messageId: v.id("messages"),
    content: v.string(),
    /** The model call failed. The text so far is kept. */
    failed: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return null;
    await closeReply(ctx, message, { content: args.content, ...(args.failed && { interrupted: "failed" as const }) });
    return null;
  },
});

/**
 * Scheduled when a reply starts, for longer than the reply job can run.
 * If the reply is still open by then, the job died without closing it:
 * mark it failed so the chat isn't stuck waiting on it.
 */
export const expireReply = internalMutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId);
    if (!message?.isStreaming) return null;
    await closeReply(ctx, message, { interrupted: "failed" });
    return null;
  },
});

/** Ends a streaming reply and frees its chat for the next message. */
export async function closeReply(
  ctx: MutationCtx,
  message: Doc<"messages">,
  fields: { content?: string; interrupted?: "failed" | "stopped" },
) {
  await ctx.db.patch(message._id, { ...fields, isStreaming: false });
  const chat = await ctx.db.get(message.chatId);
  if (!chat) throw new ConvexError("Chat not found");
  await ctx.db.patch(chat._id, { isStreaming: false });
  await countReply(ctx, message.projectId, -1);
}

async function getMessage(ctx: MutationCtx, messageId: Doc<"messages">["_id"]) {
  const message = await ctx.db.get(messageId);
  if (!message) throw new ConvexError("Message not found");
  return message;
}
