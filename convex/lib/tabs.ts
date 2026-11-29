import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/** Opens the project as the user's last tab. Does nothing if it's already open. */
export async function openTab(ctx: MutationCtx, userId: string, projectId: Id<"projects">) {
  const existing = await ctx.db
    .query("tabs")
    .withIndex("by_userId_and_projectId", (q) => q.eq("userId", userId).eq("projectId", projectId))
    .first();
  if (existing) return existing._id;

  const last = await ctx.db
    .query("tabs")
    .withIndex("by_userId_and_order", (q) => q.eq("userId", userId))
    .order("desc")
    .first();
  return await ctx.db.insert("tabs", { userId, projectId, order: last ? last.order + 1 : 0 });
}

/** Removes every tab for a project, e.g. when it's deleted. */
export async function deleteTabsFor(ctx: MutationCtx, projectId: Id<"projects">) {
  const tabs = await ctx.db
    .query("tabs")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .take(100);
  for (const tab of tabs) await ctx.db.delete(tab._id);
}
