import { v } from "convex/values";
import { providerValidator } from "../lib/integrations";
import type { NodeTypeDef } from "./types";

/**
 * A doc from somewhere else (a Google Doc…), read-only. Its latest copy,
 * as markdown, is in `linkedDocs`, fetched when it's added and again
 * before a reply reads it (linkedDocs.ts).
 */
export const linkedDocData = v.object({
  type: v.literal("linkedDoc"),
  provider: providerValidator,
  /** Its id at the provider. */
  externalId: v.string(),
});

export const linkedDocType: NodeTypeDef = {
  receives: false,
  create: async (ctx, node) => {
    if (node.data.type !== "linkedDoc") return;
    await ctx.db.insert("linkedDocs", {
      projectId: node.projectId,
      userId: node.userId,
      nodeId: node._id,
      content: "",
      fetchedAt: 0,
    });
  },
  toContext: async (ctx, node) => {
    const copy = await ctx.db
      .query("linkedDocs")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
      .unique();
    const content = copy?.content.trim() ?? "";
    if (!copy?.problem) return content;
    // What the AI is told when it can't read it, or only an old copy, so it says so rather than guess.
    if (!content) return `(Can't be read yet: ${copy.problem})`;
    return `(Couldn't be read again just now, so this copy may be out of date: ${copy.problem})\n\n${content}`;
  },
  toEditable: async (ctx, node) => {
    const copy = await ctx.db
      .query("linkedDocs")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
      .unique();
    // Only as last read: if the latest read failed, it may have moved on.
    if (!copy?.editable || copy.problem) return null;
    const { blocks, revisionId, before, after } = copy.editable;
    return { blocks: blocks.map((block) => block.text), revision: revisionId, before, after };
  },
  purge: async (ctx, node) => {
    const copy = await ctx.db
      .query("linkedDocs")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
      .unique();
    if (copy) await ctx.db.delete(copy._id);
  },
};
