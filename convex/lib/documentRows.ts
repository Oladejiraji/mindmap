import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { MAX_DOCUMENT } from "./validation";

/** A document node's text row. Callers check access first. */
export async function documentOf(ctx: QueryCtx, nodeId: Id<"nodes">): Promise<Doc<"documents"> | null> {
  return await ctx.db
    .query("documents")
    .withIndex("by_nodeId", (q) => q.eq("nodeId", nodeId))
    .unique();
}

/**
 * Every write to a document goes through here: the editor's saves and
 * accepted AI edits. Each write bumps the version, which is what makes an
 * AI edit written against an older version out of date. Returns the new
 * version.
 */
export async function writeDocument(ctx: MutationCtx, document: Doc<"documents">, content: string): Promise<number> {
  if (content.length > MAX_DOCUMENT) {
    throw new ConvexError(`A document can't be longer than ${MAX_DOCUMENT} characters`);
  }
  const version = document.version + 1;
  await ctx.db.patch(document._id, { content, version });
  return version;
}
