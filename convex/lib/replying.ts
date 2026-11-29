import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * Counts a reply starting (+1) or ending (-1) in a project, so its tab can
 * show one is being written. Called where every reply starts (startReply)
 * and where every reply ends, once (closeReply).
 */
export async function countReply(ctx: MutationCtx, projectId: Id<"projects">, delta: 1 | -1) {
  const project = await ctx.db.get(projectId);
  if (!project) return;
  await ctx.db.patch(projectId, { replying: Math.max(0, (project.replying ?? 0) + delta) });
}
