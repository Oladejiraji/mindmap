import { ConvexError, v } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireNode, requireNodes } from "./lib/access";
import { userMutation } from "./lib/functions";
import { deleteNodes, insertNode, liveMembers, positionValidator, restoreNodes } from "./lib/graph";
import { checkPosition } from "./lib/validation";
import { groupLookValidator } from "./nodeTypes/group";

/*
 * Groups: a node of type "group" whose members point to it (`groupId`).
 * Membership, not a box: members can be anywhere, and the group's look
 * decides how it shows. No nesting: a group can't be a member, and a node
 * is in at most one group.
 */

/** Where a new group's card goes when no position is given: above its members' top-left. */
const CARD_OFFSET = 48;

type AccessCtx = MutationCtx & { userId: string };

export const create = userMutation({
  args: {
    nodeIds: v.array(v.id("nodes")),
    title: v.optional(v.string()),
    look: v.optional(groupLookValidator),
    position: v.optional(positionValidator),
  },
  handler: async (ctx, args) => {
    const { nodes, project } = await requireNodes(ctx, args.nodeIds);
    await checkCanJoin(ctx, nodes);
    const groupId = await insertNode(ctx, {
      projectId: project._id,
      userId: ctx.userId,
      title: args.title ?? "Group",
      position: args.position ?? {
        x: Math.min(...nodes.map((n) => n.position.x)),
        y: Math.min(...nodes.map((n) => n.position.y)) - CARD_OFFSET,
      },
      data: { type: "group", look: args.look ?? "loose" },
    });
    for (const node of nodes) await ctx.db.patch(node._id, { groupId });
    return groupId;
  },
});

export const addMembers = userMutation({
  args: { groupId: v.id("nodes"), nodeIds: v.array(v.id("nodes")) },
  handler: async (ctx, args) => {
    const group = await requireGroup(ctx, args.groupId);
    const { nodes } = await requireNodes(ctx, args.nodeIds);
    if (nodes.some((n) => n.projectId !== group.projectId)) throw new ConvexError({ code: "NOT_FOUND", message: "Not found" });
    await checkCanJoin(ctx, nodes);
    for (const node of nodes) await ctx.db.patch(node._id, { groupId: group._id });
    return null;
  },
});

/** Takes nodes out of the group. They stay where they are. */
export const removeMembers = userMutation({
  args: { groupId: v.id("nodes"), nodeIds: v.array(v.id("nodes")) },
  handler: async (ctx, args) => {
    const group = await requireGroup(ctx, args.groupId);
    const { nodes } = await requireNodes(ctx, args.nodeIds);
    for (const node of nodes) {
      if (node.groupId === group._id) await ctx.db.patch(node._id, { groupId: undefined });
    }
    return null;
  },
});

/** Removes the group and keeps its members where they are. Returns them, so undo can regroup them. */
export const ungroup = userMutation({
  args: { groupId: v.id("nodes") },
  handler: async (ctx, args) => {
    const group = await requireGroup(ctx, args.groupId);
    const members = await liveMembers(ctx, group._id);
    for (const member of members) await ctx.db.patch(member._id, { groupId: undefined });
    await deleteNodes(ctx, [group]);
    return members.map((m) => m._id);
  },
});

/** Undoes ungroup: brings the group back with these members. */
export const regroup = userMutation({
  args: { groupId: v.id("nodes"), nodeIds: v.array(v.id("nodes")) },
  handler: async (ctx, args) => {
    const { node: group } = await requireNode(ctx, args.groupId, { includeDeleted: true });
    if (group.data.type !== "group") throw new ConvexError("Not a group");
    await restoreNodes(ctx, [group]);
    const { nodes } = await requireNodes(ctx, args.nodeIds);
    await checkCanJoin(ctx, nodes);
    for (const node of nodes) await ctx.db.patch(node._id, { groupId: group._id });
    return null;
  },
});

export const setLook = userMutation({
  args: { groupId: v.id("nodes"), look: groupLookValidator },
  handler: async (ctx, args) => {
    await requireGroup(ctx, args.groupId);
    await ctx.db.patch(args.groupId, { data: { type: "group", look: args.look } });
    return null;
  },
});

/** Moves the group and every member by the same amount. */
export const move = userMutation({
  args: { groupId: v.id("nodes"), delta: positionValidator },
  handler: async (ctx, args) => {
    const group = await requireGroup(ctx, args.groupId);
    for (const node of [group, ...(await liveMembers(ctx, group._id))]) {
      const position = { x: node.position.x + args.delta.x, y: node.position.y + args.delta.y };
      checkPosition(position);
      await ctx.db.patch(node._id, { position });
    }
    return null;
  },
});

async function requireGroup(ctx: AccessCtx, groupId: Id<"nodes">): Promise<Doc<"nodes">> {
  const { node } = await requireNode(ctx, groupId);
  if (node.data.type !== "group") throw new ConvexError("Not a group");
  return node;
}

/** Throws unless every node can join a group: not a group itself, and not in another live group. */
async function checkCanJoin(ctx: MutationCtx, nodes: Doc<"nodes">[]): Promise<void> {
  for (const node of nodes) {
    if (node.data.type === "group") {
      throw new ConvexError({ code: "NESTED_GROUP", message: "A group can't go inside another group" });
    }
    if (!node.groupId) continue;
    const current = await ctx.db.get(node.groupId);
    if (current && current.deletedAt === undefined) {
      throw new ConvexError({ code: "ALREADY_GROUPED", message: "A node can only be in one group" });
    }
  }
}
