import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { nodeType } from "./nodeTypes";

/*
 * Removing rows for good. Deleting a node only marks it (so restore and
 * undo keep its id); these remove what's been marked long enough, and
 * everything left of a deleted project. Each runs in batches and
 * schedules itself until it's done.
 */

/** How long a deleted node or connection can still be restored. */
export const KEEP_DELETED_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH = 100;

/** Removes nodes and connections deleted more than KEEP_DELETED_MS ago. Run daily (crons.ts). */
export const deleted = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - KEEP_DELETED_MS;
    const nodes = await ctx.db
      .query("nodes")
      .withIndex("by_deletedAt", (q) => q.gt("deletedAt", 0).lt("deletedAt", cutoff))
      .take(BATCH);
    for (const node of nodes) await purgeNode(ctx, node);

    const edges = await ctx.db
      .query("edges")
      .withIndex("by_deletedAt", (q) => q.gt("deletedAt", 0).lt("deletedAt", cutoff))
      .take(BATCH);
    for (const edge of edges) await ctx.db.delete(edge._id);

    if (nodes.length === BATCH || edges.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.purge.deleted, {});
    }
    return null;
  },
});

/** Removes every node and connection of a deleted project. Scheduled by projects.remove. */
export const project = internalMutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const nodes = await ctx.db
      .query("nodes")
      .withIndex("by_projectId_and_deletedAt", (q) => q.eq("projectId", args.projectId))
      .take(BATCH);
    for (const node of nodes) await purgeNode(ctx, node);

    const edges = await ctx.db
      .query("edges")
      .withIndex("by_projectId_and_deletedAt", (q) => q.eq("projectId", args.projectId))
      .take(BATCH);
    for (const edge of edges) await ctx.db.delete(edge._id);

    if (nodes.length === BATCH || edges.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.purge.project, args);
    }
    return null;
  },
});

/**
 * How old a stored file must be before it's swept for having no node: an
 * upload is made a node right after it lands, so a day leaves plenty of
 * room for one still on its way.
 */
export const KEEP_UNUSED_FILE_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes stored files no node uses: uploads whose node was never made
 * (a drop that failed partway). A deleted node keeps its files until it's
 * purged. Walks the whole storage table in pages. Run daily (crons.ts).
 */
export const orphanFiles = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const cutoff = Date.now() - KEEP_UNUSED_FILE_MS;
    const page = await ctx.db.system.query("_storage").paginate({ numItems: BATCH, cursor: args.cursor ?? null });
    for (const file of page.page) {
      if (file._creationTime > cutoff) continue;
      const used =
        (await ctx.db
          .query("nodes")
          .withIndex("by_data_storageId", (q) => q.eq("data.storageId", file._id))
          .first()) ??
        (await ctx.db
          .query("nodes")
          .withIndex("by_data_previewStorageId", (q) => q.eq("data.previewStorageId", file._id))
          .first());
      if (!used) await ctx.storage.delete(file._id);
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.purge.orphanFiles, { cursor: page.continueCursor });
    return null;
  },
});

/** Removes a node, its type's rows, its thread and suggestions, and every connection into or out of it. */
async function purgeNode(ctx: MutationCtx, node: Doc<"nodes">): Promise<void> {
  await nodeType(node).purge(ctx, node);
  // Its thread, if it has one: any node can.
  const chat = await ctx.db
    .query("chats")
    .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
    .unique();
  if (chat) {
    for await (const message of ctx.db
      .query("messages")
      .withIndex("by_chatId_and_index", (q) => q.eq("chatId", chat._id))) {
      await ctx.db.delete(message._id);
    }
    await ctx.db.delete(chat._id);
  }
  for await (const suggestion of ctx.db
    .query("suggestions")
    .withIndex("by_nodeId_and_status", (q) => q.eq("nodeId", node._id))) {
    await ctx.db.delete(suggestion._id);
  }
  for (const index of ["by_from_and_deletedAt", "by_to_and_deletedAt"] as const) {
    const end = index === "by_from_and_deletedAt" ? "from" : "to";
    for await (const edge of ctx.db
      .query("edges")
      .withIndex(index, (q) => q.eq(end, node._id as Id<"nodes">))) {
      await ctx.db.delete(edge._id);
    }
  }
  await ctx.db.delete(node._id);
}
