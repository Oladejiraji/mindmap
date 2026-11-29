import { v } from "convex/values";
import { chatTurns } from "../lib/chatTurns";
import type { NodeTypeDef } from "./types";

/** A conversation with the AI. Its messages are its content. */
export const chatData = v.object({ type: v.literal("chat") });

export const chatType: NodeTypeDef = {
  receives: true,
  create: async (ctx, node) => {
    await ctx.db.insert("chats", { projectId: node.projectId, nodeId: node._id });
  },
  // Its conversation, as a transcript.
  toContext: async (ctx, node) =>
    (await chatTurns(ctx, node._id))
      .map((turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${turn.content}`)
      .join("\n\n"),
  purge: async (ctx, node) => {
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
      .unique();
    if (!chat) return;
    for await (const message of ctx.db
      .query("messages")
      .withIndex("by_chatId_and_index", (q) => q.eq("chatId", chat._id))) {
      await ctx.db.delete(message._id);
    }
    await ctx.db.delete(chat._id);
  },
};
