import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { findNode, requireNode } from "./lib/access";
import { documentOf as documentRow, writeDocument } from "./lib/documentRows";
import { userMutation, userQuery } from "./lib/functions";

/*
 * A document node's text. Kept apart from the node so that typing only
 * reruns the document's own card, not the whole canvas.
 */

export const get = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const node = await findNode(ctx, args.nodeId);
    if (!node) return null;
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
    const { node } = await requireNode(ctx, args.nodeId);
    return await writeDocument(ctx, await documentOf(ctx, node), args.content);
  },
});

async function documentOf(ctx: QueryCtx, node: Doc<"nodes">): Promise<Doc<"documents">> {
  if (node.data.type !== "document") throw new ConvexError("Not a document");
  const document = await documentRow(ctx, node._id);
  if (!document) throw new ConvexError("Document not found");
  return document;
}
