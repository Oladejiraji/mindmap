import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { nodeType, type NodeData } from "../nodeTypes";
import { checkPosition, checkSize, normalizeTitle } from "./validation";

/*
 * The canvas's rules, shared by the functions that change it: how a node
 * is made, which connections are allowed, and how deleting and restoring
 * keep nodes and their connections together. Callers check access first
 * (lib/access).
 */

/** Live nodes and edges in a project are read whole; these keep that bounded. */
export const MAX_NODES = 2000;
export const MAX_EDGES = 4000;
/** How far "is this upstream of that" walks before giving up. */
const MAX_WALK = 5000;

export const positionValidator = v.object({ x: v.number(), y: v.number() });
export const sizeValidator = v.object({ width: v.number(), height: v.number() });

const rejected = (code: string, message: string) => new ConvexError({ code, message });

/** Inserts a node and the rows its type keeps. */
export async function insertNode(
  ctx: MutationCtx,
  fields: {
    projectId: Id<"projects">;
    userId: string;
    title: string;
    position: { x: number; y: number };
    size?: { width: number; height: number };
    groupId?: Id<"nodes">;
    data: NodeData;
  },
): Promise<Id<"nodes">> {
  checkPosition(fields.position);
  if (fields.size) checkSize(fields.size);
  const nodeId = await ctx.db.insert("nodes", { ...fields, title: normalizeTitle(fields.title) });
  const node = (await ctx.db.get(nodeId))!;
  await nodeType(node).create(ctx, node);
  return nodeId;
}

export async function liveNodes(ctx: QueryCtx, projectId: Id<"projects">): Promise<Doc<"nodes">[]> {
  return await ctx.db
    .query("nodes")
    .withIndex("by_projectId_and_deletedAt", (q) => q.eq("projectId", projectId).eq("deletedAt", undefined))
    .take(MAX_NODES);
}

export async function liveEdges(ctx: QueryCtx, projectId: Id<"projects">): Promise<Doc<"edges">[]> {
  return await ctx.db
    .query("edges")
    .withIndex("by_projectId_and_deletedAt", (q) => q.eq("projectId", projectId).eq("deletedAt", undefined))
    .take(MAX_EDGES);
}

/** A group's members that aren't deleted. */
export async function liveMembers(ctx: QueryCtx, groupId: Id<"nodes">): Promise<Doc<"nodes">[]> {
  return await ctx.db
    .query("nodes")
    .withIndex("by_groupId_and_deletedAt", (q) => q.eq("groupId", groupId).eq("deletedAt", undefined))
    .take(MAX_NODES);
}

/** Connections into the node that aren't deleted. */
async function liveEdgesInto(ctx: QueryCtx, nodeId: Id<"nodes">): Promise<Doc<"edges">[]> {
  return await ctx.db
    .query("edges")
    .withIndex("by_to_and_deletedAt", (q) => q.eq("to", nodeId).eq("deletedAt", undefined))
    .take(MAX_EDGES);
}

/** Connections into or out of the node that aren't deleted. */
async function liveEdgesTouching(ctx: QueryCtx, nodeId: Id<"nodes">): Promise<Doc<"edges">[]> {
  const out = await ctx.db
    .query("edges")
    .withIndex("by_from_and_deletedAt", (q) => q.eq("from", nodeId).eq("deletedAt", undefined))
    .take(MAX_EDGES);
  return [...(await liveEdgesInto(ctx, nodeId)), ...out];
}

/** Whether `target` is `start` or upstream of it: what connecting `start` into `target` would loop through. */
async function isUpstream(ctx: QueryCtx, target: Id<"nodes">, start: Id<"nodes">): Promise<boolean> {
  const seen = new Set<Id<"nodes">>([start]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === target) return true;
    for (const edge of await liveEdgesInto(ctx, current)) {
      if (seen.has(edge.from)) continue;
      if (seen.size >= MAX_WALK) throw rejected("TOO_LARGE", "This canvas is too large to check that connection");
      seen.add(edge.from);
      queue.push(edge.from);
    }
  }
  return false;
}

/**
 * Throws unless `from` can be connected into `to`: both live and in the
 * same project, not the same node, `to` a type that receives, not already
 * connected, and no loop (a loop would leave "everything upstream" with no
 * answer).
 */
export async function checkConnection(ctx: QueryCtx, from: Doc<"nodes">, to: Doc<"nodes">): Promise<void> {
  if (from.deletedAt !== undefined || to.deletedAt !== undefined || from.projectId !== to.projectId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Not found" });
  }
  if (from._id === to._id) throw rejected("SELF_CONNECTION", "A node can't connect to itself");
  if (!nodeType(to).receives) throw rejected("CANNOT_RECEIVE", "This node can't receive connections");
  const into = await liveEdgesInto(ctx, to._id);
  if (into.some((edge) => edge.from === from._id)) throw rejected("ALREADY_CONNECTED", "These are already connected");
  if (await isUpstream(ctx, to._id, from._id)) throw rejected("CYCLE", "That connection would make a loop");
}

/**
 * Deletes the nodes, and a deleted group's members with it, by marking
 * them. Their connections are marked as deleted with them, at the same
 * time, which is how restore knows which connections went with which
 * delete. Returns every node deleted.
 */
export async function deleteNodes(ctx: MutationCtx, nodes: Doc<"nodes">[]): Promise<Id<"nodes">[]> {
  const deletedAt = Date.now();
  const all = new Map(nodes.map((n) => [n._id, { node: n, withGroup: false }]));
  for (const node of nodes) {
    if (node.data.type !== "group") continue;
    for (const member of await liveMembers(ctx, node._id)) {
      if (!all.has(member._id)) all.set(member._id, { node: member, withGroup: true });
    }
  }
  for (const { node, withGroup } of all.values()) {
    for (const edge of await liveEdgesTouching(ctx, node._id)) {
      if (edge.deletedAt === undefined) await ctx.db.patch(edge._id, { deletedAt, deletedWithNode: true });
    }
    await ctx.db.patch(node._id, { deletedAt, ...(withGroup && { deletedWithGroup: true }) });
  }
  return [...all.keys()];
}

/**
 * Brings deleted nodes back, with whatever was deleted with them: a
 * group's members, and connections marked at the same time. A connection
 * that would no longer be allowed (it would now make a loop) stays
 * deleted.
 */
export async function restoreNodes(ctx: MutationCtx, nodes: Doc<"nodes">[]): Promise<void> {
  const deleted = nodes.filter((n) => n.deletedAt !== undefined);
  const restored = new Map<Id<"nodes">, number>();
  for (const node of deleted) {
    restored.set(node._id, node.deletedAt!);
    if (node.data.type !== "group") continue;
    const members = await ctx.db
      .query("nodes")
      .withIndex("by_groupId_and_deletedAt", (q) => q.eq("groupId", node._id).eq("deletedAt", node.deletedAt))
      .take(MAX_NODES);
    for (const member of members) {
      if (member.deletedWithGroup) restored.set(member._id, node.deletedAt!);
    }
  }
  for (const id of restored.keys()) await ctx.db.patch(id, { deletedAt: undefined, deletedWithGroup: undefined });
  // A member brought back without its group leaves the group.
  for (const node of deleted) {
    if (!node.groupId || restored.has(node.groupId)) continue;
    const group = await ctx.db.get(node.groupId);
    if (!group || group.deletedAt !== undefined) await ctx.db.patch(node._id, { groupId: undefined });
  }

  for (const [id, deletedAt] of restored) {
    const edges = [
      ...(await ctx.db
        .query("edges")
        .withIndex("by_from_and_deletedAt", (q) => q.eq("from", id).eq("deletedAt", deletedAt))
        .take(MAX_EDGES)),
      ...(await ctx.db
        .query("edges")
        .withIndex("by_to_and_deletedAt", (q) => q.eq("to", id).eq("deletedAt", deletedAt))
        .take(MAX_EDGES)),
    ];
    for (const edge of edges) {
      if (edge.deletedWithNode) await restoreEdge(ctx, edge);
    }
  }
}

/** Brings a deleted connection back, if it's still allowed. Returns whether it did. */
export async function restoreEdge(ctx: MutationCtx, edge: Doc<"edges">): Promise<boolean> {
  const current = await ctx.db.get(edge._id);
  if (!current || current.deletedAt === undefined) return false;
  const [from, to] = await Promise.all([ctx.db.get(edge.from), ctx.db.get(edge.to)]);
  if (!from || !to) return false;
  try {
    await checkConnection(ctx, from, to);
  } catch {
    return false;
  }
  await ctx.db.patch(edge._id, { deletedAt: undefined, deletedWithNode: undefined });
  return true;
}
