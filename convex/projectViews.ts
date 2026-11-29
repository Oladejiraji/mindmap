import { v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireProject } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";

/*
 * Where you last were in each project: the node in focus, or the canvas.
 * A tab, Home or a link brings you back there. Zoom and pan are kept in
 * the browser instead.
 */

/** Saves the node in focus, or the canvas (`null`). */
export const save = userMutation({
  args: { projectId: v.id("projects"), focus: v.union(v.id("nodes"), v.null()) },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const focus = args.focus ?? undefined;
    if (focus) {
      const node = await ctx.db.get(focus);
      if (!node || node.projectId !== args.projectId) return null;
    }
    const existing = await ctx.db
      .query("projectViews")
      .withIndex("by_userId_and_projectId", (q) => q.eq("userId", ctx.userId).eq("projectId", args.projectId))
      .unique();
    if (existing) {
      if (existing.focus !== focus) await ctx.db.patch(existing._id, { focus });
    } else {
      await ctx.db.insert("projectViews", { userId: ctx.userId, projectId: args.projectId, focus });
    }
    return null;
  },
});

/** The node you last had in focus in one project, or null for the canvas. */
export const get = userQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    return await readFocus(ctx, ctx.userId, args.projectId);
  },
});

/** The node you last had in focus, per project, for Home's links. Projects on the canvas are left out. */
export const mine = userQuery({
  args: {},
  handler: async (ctx) => {
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", ctx.userId))
      .order("desc")
      .take(100);
    const views: Record<Id<"projects">, Id<"nodes">> = {};
    for (const project of projects) {
      const focus = await readFocus(ctx, ctx.userId, project._id);
      if (focus) views[project._id] = focus;
    }
    return views;
  },
});

/** The saved focus, unless that node was deleted since. Callers check access. */
export async function readFocus(
  ctx: QueryCtx,
  userId: string,
  projectId: Id<"projects">,
): Promise<Id<"nodes"> | null> {
  const view = await ctx.db
    .query("projectViews")
    .withIndex("by_userId_and_projectId", (q) => q.eq("userId", userId).eq("projectId", projectId))
    .unique();
  if (!view?.focus) return null;
  const node = await ctx.db.get(view.focus);
  return node && node.deletedAt === undefined && node.projectId === projectId ? node._id : null;
}
