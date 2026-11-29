import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireNode } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";
import { MAX_DOCUMENT } from "./lib/validation";

/*
 * A document node's text. Kept apart from the node so that typing only
 * reruns the document's own card, not the whole canvas.
 */

export const get = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node } = await requireNode(ctx, args.nodeId);
    const document = await documentOf(ctx, node);
    return { content: document.content, version: document.version };
  },
});

/**
 * Saves the text. Every save bumps the version, which is what makes an
 * AI edit written against an older version out of date. Returns the new
 * version.
 */
export const save = userMutation({
  args: { nodeId: v.id("nodes"), content: v.string() },
  handler: async (ctx, args) => {
    if (args.content.length > MAX_DOCUMENT) {
      throw new ConvexError(`A document can't be longer than ${MAX_DOCUMENT} characters`);
    }
    const { node } = await requireNode(ctx, args.nodeId);
    const document = await documentOf(ctx, node);
    const version = document.version + 1;
    await ctx.db.patch(document._id, { content: args.content, version });
    return version;
  },
});

async function documentOf(ctx: QueryCtx, node: Doc<"nodes">): Promise<Doc<"documents">> {
  if (node.data.type !== "document") throw new ConvexError("Not a document");
  const document = await ctx.db
    .query("documents")
    .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
    .unique();
  if (!document) throw new ConvexError("Document not found");
  return document;
}
