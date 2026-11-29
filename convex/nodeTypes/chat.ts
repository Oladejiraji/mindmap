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
  // Its thread is removed with any node's (purge.ts).
  purge: async () => {},
};
