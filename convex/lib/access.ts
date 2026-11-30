import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

/*
 * Who can open what. Convex has no row-level security, so every function
 * that touches a project, or anything in one, gets its row through here.
 * Every row carries `projectId`, and the project alone decides access:
 * when teams come, `canOpen` changes and nothing else does.
 *
 * Someone without access gets NOT_FOUND, not "forbidden", so they can't
 * even learn that the row exists.
 */

/** A signed-in function's ctx (userQuery, userMutation, llmMutation). */
export type AccessCtx = (QueryCtx | MutationCtx) & { userId: string };

const notFound = () => new ConvexError({ code: "NOT_FOUND", message: "Not found" });

/** Whether this person can open the project. */
export function canOpen(project: Doc<"projects">, userId: string): boolean {
  return project.userId === userId;
}

export async function requireProject(ctx: AccessCtx, projectId: Id<"projects">): Promise<Doc<"projects">> {
  const project = await ctx.db.get(projectId);
  if (!project || !canOpen(project, ctx.userId)) throw notFound();
  return project;
}

type RowOptions = {
  /** Also returns a deleted row, for restoring it. */
  includeDeleted?: boolean;
};

export async function requireNode(
  ctx: AccessCtx,
  nodeId: Id<"nodes">,
  options: RowOptions = {},
): Promise<{ node: Doc<"nodes">; project: Doc<"projects"> }> {
  const node = await ctx.db.get(nodeId);
  if (!node || (node.deletedAt !== undefined && !options.includeDeleted)) throw notFound();
  return { node, project: await requireProject(ctx, node.projectId) };
}

/**
 * A node to read, or null if it's been deleted. For queries a node's open
 * view subscribes to: deleting the node reruns them once before the view
 * unsubscribes, and that run should come back empty, not fail. Someone
 * else's node is still NOT_FOUND.
 */
export async function findNode(ctx: AccessCtx, nodeId: Id<"nodes">): Promise<Doc<"nodes"> | null> {
  const node = await ctx.db.get(nodeId);
  if (!node) return null;
  await requireProject(ctx, node.projectId);
  return node.deletedAt === undefined ? node : null;
}

export async function requireEdge(
  ctx: AccessCtx,
  edgeId: Id<"edges">,
  options: RowOptions = {},
): Promise<{ edge: Doc<"edges">; project: Doc<"projects"> }> {
  const edge = await ctx.db.get(edgeId);
  if (!edge || (edge.deletedAt !== undefined && !options.includeDeleted)) throw notFound();
  return { edge, project: await requireProject(ctx, edge.projectId) };
}

/** Each node, checked, and all in the same project. For functions that act on several at once. */
export async function requireNodes(
  ctx: AccessCtx,
  nodeIds: Id<"nodes">[],
  options: RowOptions = {},
): Promise<{ nodes: Doc<"nodes">[]; project: Doc<"projects"> }> {
  if (nodeIds.length === 0) throw new ConvexError("No nodes given");
  const nodes: Doc<"nodes">[] = [];
  for (const id of new Set(nodeIds)) {
    const node = await ctx.db.get(id);
    if (!node || (node.deletedAt !== undefined && !options.includeDeleted)) throw notFound();
    nodes.push(node);
  }
  const projectId = nodes[0].projectId;
  if (nodes.some((n) => n.projectId !== projectId)) throw notFound();
  return { nodes, project: await requireProject(ctx, projectId) };
}
