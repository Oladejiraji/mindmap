import { v } from "convex/values";
import { internal } from "./_generated/api";
import { requireProject } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";
import { insertNode } from "./lib/graph";
import { deleteTabsFor } from "./lib/tabs";
import { normalizeTitle, UNTITLED } from "./lib/validation";

/** Your projects, most recently changed first. */
export const list = userQuery({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("projects")
      .withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", ctx.userId))
      .order("desc")
      .take(100);
  },
});

export const get = userQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    return await requireProject(ctx, args.projectId);
  },
});

/**
 * A new project, with a chat to start in. Its tab opens when you go to it
 * (the project page opens it), so the New project tab you made it from
 * turns into it, rather than both showing while the first message sends.
 */
export const create = userMutation({
  args: {
    name: v.optional(v.string()),
    /** The name is a stand-in, taken from the first message: naming its first chat names the project too. */
    autoNamed: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const name = normalizeTitle(args.name ?? UNTITLED, "Project name");
    const projectId = await ctx.db.insert("projects", {
      userId: ctx.userId,
      name,
      ...(args.autoNamed && { autoNamed: true }),
      updatedAt: Date.now(),
    });
    const chatId = await insertNode(ctx, {
      projectId,
      userId: ctx.userId,
      title: UNTITLED,
      position: { x: 0, y: 0 },
      data: { type: "chat" },
    });
    return { projectId, chatId };
  },
});

export const rename = userMutation({
  args: { projectId: v.id("projects"), name: v.string() },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const name = normalizeTitle(args.name, "Project name");
    await ctx.db.patch(args.projectId, { name, autoNamed: undefined, updatedAt: Date.now() });
    return null;
  },
});

/**
 * Deletes the project for good (not undoable, unlike deleting a node).
 * The project and its tabs go now; its nodes and everything they hold
 * are removed in batches afterwards (purge.project).
 */
export const remove = userMutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    await deleteTabsFor(ctx, args.projectId);
    for await (const view of ctx.db
      .query("projectViews")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))) {
      await ctx.db.delete(view._id);
    }
    await ctx.db.delete(args.projectId);
    await ctx.scheduler.runAfter(0, internal.purge.project, { projectId: args.projectId });
    return null;
  },
});
