import { v } from "convex/values";
import { requireNode } from "./lib/access";
import { userQuery } from "./lib/functions";

/*
 * A node's AI thread. Messages are append-only. Sending and the reply
 * job come back with context (step 3 of doc/canvas-graph.md).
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
