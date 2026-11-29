import { v } from "convex/values";
import type { NodeTypeDef } from "./types";

/** A markdown document. Its text is in `documents`, so typing doesn't rerun the canvas. */
export const documentData = v.object({ type: v.literal("document") });

export const documentType: NodeTypeDef = {
  receives: false,
  create: async (ctx, node) => {
    await ctx.db.insert("documents", {
      projectId: node.projectId,
      userId: node.userId,
      nodeId: node._id,
      content: "",
      version: 0,
    });
  },
  toContext: async (ctx, node) => {
    const document = await ctx.db
      .query("documents")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
      .unique();
    return document?.content.trim() ?? "";
  },
  purge: async (ctx, node) => {
    const document = await ctx.db
      .query("documents")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
      .unique();
    if (document) await ctx.db.delete(document._id);
  },
};
