import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { requireNode, requireNodes, requireProject } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";
import {
  checkConnection,
  deleteNodes,
  insertNode,
  liveNodes,
  positionValidator,
  restoreNodes,
  sizeValidator,
} from "./lib/graph";
import { documentOf, writeDocument } from "./lib/documentRows";
import { attacher } from "./lib/attach";
import { DEFAULT_SIZES } from "./lib/nodeSizes";
import { checkPosition, checkSize, MAX_TITLE, normalizeTitle, UNTITLED } from "./lib/validation";

/*
 * The canvas's nodes. Groups have their own functions (groups.ts); every
 * other node type is made here. Deleting only marks a node, so restore
 * (the Restore toast, undo) brings it back with its id and connections.
 */

/** How many nodes one move can carry, e.g. a dragged selection. */
const MAX_MOVE = 500;

/** Every node on the canvas. */
export const list = userQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    return await liveNodes(ctx, args.projectId);
  },
});

export const get = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node } = await requireNode(ctx, args.nodeId);
    return node;
  },
});

/**
 * Makes a node of a type you add by hand. With `connectFrom`, also
 * connects that node into it, in the same transaction (a connection
 * dragged out to empty canvas): if the connection isn't allowed, no node
 * is made either.
 */
export const create = userMutation({
  args: {
    projectId: v.id("projects"),
    type: v.union(v.literal("chat"), v.literal("document")),
    position: positionValidator,
    title: v.optional(v.string()),
    size: v.optional(sizeValidator),
    connectFrom: v.optional(v.id("nodes")),
  },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const from = args.connectFrom && (await requireNode(ctx, args.connectFrom)).node;
    const nodeId = await insertNode(ctx, {
      projectId: args.projectId,
      userId: ctx.userId,
      title: args.title ?? UNTITLED,
      position: args.position,
      size: args.size,
      data: { type: args.type },
    });
    if (from) {
      await checkConnection(ctx, from, (await ctx.db.get(nodeId))!);
      await ctx.db.insert("edges", { projectId: args.projectId, userId: ctx.userId, from: from._id, to: nodeId });
    }
    await ctx.db.patch(args.projectId, { updatedAt: Date.now() });
    return nodeId;
  },
});

/** How many files one drop can add. */
const MAX_IMPORT = 20;

/**
 * Adds a document node for each dropped markdown file, with its text, all
 * in one transaction: either every file lands or none does. Returns the
 * new nodes' ids, in order.
 */
export const importDocuments = userMutation({
  args: {
    projectId: v.id("projects"),
    documents: v.array(
      v.object({
        title: v.string(),
        content: v.string(),
        /** Where it was dropped. Without one, it goes beside `connectTo`. */
        position: v.optional(positionValidator),
      }),
    ),
    /** A chat the files were attached to in its composer: each document goes beside it and connects into it. */
    connectTo: v.optional(v.id("nodes")),
  },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const attach = await attacher(ctx, args.projectId, args.connectTo);
    if (args.documents.length === 0) return [];
    if (args.documents.length > MAX_IMPORT) {
      throw new ConvexError(`You can drop up to ${MAX_IMPORT} files at a time`);
    }
    const nodeIds: Id<"nodes">[] = [];
    for (const { title, content, position } of args.documents) {
      const nodeId = await insertNode(ctx, {
        projectId: args.projectId,
        userId: ctx.userId,
        title: title.trim().slice(0, MAX_TITLE) || UNTITLED,
        position: attach.position(position, DEFAULT_SIZES.document),
        data: { type: "document" },
      });
      await writeDocument(ctx, (await documentOf(ctx, nodeId))!, content);
      await attach.connect(nodeId);
      nodeIds.push(nodeId);
    }
    await ctx.db.patch(args.projectId, { updatedAt: Date.now() });
    return nodeIds;
  },
});

/**
 * Names an untitled node from the AI's suggestion, and its project too
 * while that's untitled. Leaves either alone if the user named it meanwhile.
 */
export const setGeneratedTitle = internalMutation({
  args: { nodeId: v.id("nodes"), title: v.string() },
  handler: async (ctx, args) => {
    const node = await ctx.db.get(args.nodeId);
    if (!node || node.title !== UNTITLED) return null;
    const title = normalizeTitle(args.title, "Node title");
    await ctx.db.patch(node._id, { title });
    const project = await ctx.db.get(node.projectId);
    // A project still untitled, or named from the first message as a stand-in, takes its chat's name.
    if (project && (project.name === UNTITLED || project.autoNamed)) {
      await ctx.db.patch(project._id, { name: title, autoNamed: undefined, updatedAt: Date.now() });
    }
    return null;
  },
});

/** Moves nodes to where they were dropped. To move a group with its members, use groups.move. */
export const move = userMutation({
  args: { moves: v.array(v.object({ nodeId: v.id("nodes"), position: positionValidator })) },
  handler: async (ctx, args) => {
    if (args.moves.length > MAX_MOVE) throw new Error(`Can't move more than ${MAX_MOVE} nodes at once`);
    await requireNodes(
      ctx,
      args.moves.map((m) => m.nodeId),
    );
    for (const { nodeId, position } of args.moves) {
      checkPosition(position);
      await ctx.db.patch(nodeId, { position });
    }
    return null;
  },
});

/**
 * Sets the card's size, or (with `null`) back to the type's default.
 * Resizing from a top or left edge moves the card too: pass where it is now.
 */
export const resize = userMutation({
  args: {
    nodeId: v.id("nodes"),
    size: v.union(sizeValidator, v.null()),
    position: v.optional(positionValidator),
  },
  handler: async (ctx, args) => {
    await requireNode(ctx, args.nodeId);
    if (args.size) checkSize(args.size);
    if (args.position) checkPosition(args.position);
    await ctx.db.patch(args.nodeId, { size: args.size ?? undefined, ...(args.position && { position: args.position }) });
    return null;
  },
});

export const rename = userMutation({
  args: { nodeId: v.id("nodes"), title: v.string() },
  handler: async (ctx, args) => {
    const { node } = await requireNode(ctx, args.nodeId);
    await ctx.db.patch(args.nodeId, { title: normalizeTitle(args.title) });
    await ctx.db.patch(node.projectId, { updatedAt: Date.now() });
    return null;
  },
});

/**
 * Deletes nodes with their connections. A group goes with its members;
 * to keep them, use groups.ungroup. Returns every node deleted, for undo.
 */
export const remove = userMutation({
  args: { nodeIds: v.array(v.id("nodes")) },
  handler: async (ctx, args) => {
    const { nodes, project } = await requireNodes(ctx, args.nodeIds);
    const deleted = await deleteNodes(ctx, nodes);
    await ctx.db.patch(project._id, { updatedAt: Date.now() });
    return deleted;
  },
});

/** Brings deleted nodes back, with what was deleted with them. */
export const restore = userMutation({
  args: { nodeIds: v.array(v.id("nodes")) },
  handler: async (ctx, args) => {
    const { nodes, project } = await requireNodes(ctx, args.nodeIds, { includeDeleted: true });
    await restoreNodes(ctx, nodes);
    await ctx.db.patch(project._id, { updatedAt: Date.now() });
    return null;
  },
});
