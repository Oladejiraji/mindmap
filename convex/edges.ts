import { v } from "convex/values";
import { requireEdge, requireNode, requireProject } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";
import { checkConnection, liveEdges, restoreEdge } from "./lib/graph";

/*
 * Connections between nodes: `to` reads `from`. The rules (which types
 * receive, no loops, no duplicates) are in lib/graph's checkConnection.
 */

/** Every connection on the canvas. */
export const list = userQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    return await liveEdges(ctx, args.projectId);
  },
});

export const connect = userMutation({
  args: { from: v.id("nodes"), to: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node: from } = await requireNode(ctx, args.from);
    const { node: to } = await requireNode(ctx, args.to);
    await checkConnection(ctx, from, to);
    return await ctx.db.insert("edges", { projectId: from.projectId, userId: ctx.userId, from: from._id, to: to._id });
  },
});

/** Removes a connection. Only marks it, so undo can bring it back. */
export const disconnect = userMutation({
  args: { edgeId: v.id("edges") },
  handler: async (ctx, args) => {
    await requireEdge(ctx, args.edgeId);
    await ctx.db.patch(args.edgeId, { deletedAt: Date.now() });
    return null;
  },
});

/** Brings a removed connection back. Returns false if it's no longer allowed (it would now make a loop). */
export const restore = userMutation({
  args: { edgeId: v.id("edges") },
  handler: async (ctx, args) => {
    const { edge } = await requireEdge(ctx, args.edgeId, { includeDeleted: true });
    return await restoreEdge(ctx, edge);
  },
});
