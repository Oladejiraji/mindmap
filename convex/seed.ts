import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { DEMO_PROJECTS, PRICING_PROJECT, RECORDING_PROJECT, type SeedNode } from "./lib/demoSeed";
import { documentOf, writeDocument } from "./lib/documentRows";
import { insertNode } from "./lib/graph";
import { DEFAULT_SIZES } from "./lib/nodeSizes";
import { deleteTabsFor, openTab } from "./lib/tabs";

/*
 * Demo data for a user's account: projects on the canvas, made from the
 * outlines in lib/demoSeed. Internal only.
 *   npx convex run seed:demo '{"email":"someone@example.com"}'
 *   npx convex run seed:clearDemo '{"email":"someone@example.com"}'
 *   npx convex run seed:recording '{"email":"someone@example.com"}'
 *   npx convex run seed:recording '{"email":"someone@example.com","project":"pricing"}'
 *   npx convex run seed:clearRecording '{"email":"someone@example.com","project":"pricing"}'
 */

const RECORDINGS = { japan: RECORDING_PROJECT, pricing: PRICING_PROJECT };
const recordingArg = v.optional(v.union(v.literal("japan"), v.literal("pricing")));

/** Space between columns (one per depth) and between rows. */
const COLUMN = DEFAULT_SIZES.document.width + DEFAULT_SIZES.chat.width + 200;
const ROW_GAP = 60;

async function userIdFor(ctx: MutationCtx, email: string): Promise<string> {
  // Small table; there's no index on email.
  const users = await ctx.db.query("users").take(1000);
  const user = users.find((u) => u.email === email);
  if (!user) throw new Error(`No user with email ${email}`);
  // Access uses the identity's subject, the last part of the token identifier.
  return user.tokenIdentifier.split("|").at(-1)!;
}

/**
 * An outline as a canvas: each topic's document in a column by depth, its
 * chat (if it has one) just right of it, reading the document and the
 * parent topic's. Returns how many nodes it made.
 */
async function plant(ctx: MutationCtx, userId: string, projectId: Id<"projects">, root: SeedNode): Promise<number> {
  let row = 0;
  let count = 0;
  const visit = async (topic: SeedNode, depth: number, parentDoc: Id<"nodes"> | null) => {
    const x = depth * COLUMN;
    const y = row;
    const docId = await insertNode(ctx, {
      projectId,
      userId,
      title: topic.title,
      position: { x, y },
      data: { type: "document" },
    });
    count++;
    const document = await documentOf(ctx, docId);
    if (document && topic.content) await writeDocument(ctx, document, topic.content);
    if (topic.chat?.length) {
      const chatId = await insertNode(ctx, {
        projectId,
        userId,
        title: topic.title,
        position: { x: x + DEFAULT_SIZES.document.width + 80, y },
        data: { type: "chat" },
      });
      count++;
      const chat = (await ctx.db.query("chats").withIndex("by_nodeId", (q) => q.eq("nodeId", chatId)).unique())!;
      let index = 0;
      for (const [user, assistant] of topic.chat) {
        await ctx.db.insert("messages", { projectId, chatId: chat._id, role: "user", content: user, index: index++ });
        await ctx.db.insert("messages", { projectId, chatId: chat._id, role: "assistant", content: assistant, index: index++ });
      }
      for (const from of [docId, parentDoc]) {
        if (from) await ctx.db.insert("edges", { projectId, userId, from, to: chatId });
      }
    }
    row += Math.max(DEFAULT_SIZES.document.height, topic.chat?.length ? DEFAULT_SIZES.chat.height : 0) + ROW_GAP;
    for (const child of topic.children ?? []) await visit(child, depth + 1, docId);
  };
  await visit(root, 0, null);
  return count;
}

/** Removes the user's projects with these names, the same way deleting one does. */
async function removeNamed(ctx: MutationCtx, userId: string, names: ReadonlySet<string>): Promise<number> {
  const projects = await ctx.db
    .query("projects")
    .withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", userId))
    .take(500);
  let removed = 0;
  for (const project of projects.filter((p) => names.has(p.name))) {
    await deleteTabsFor(ctx, project._id);
    for await (const view of ctx.db.query("projectViews").withIndex("by_projectId", (q) => q.eq("projectId", project._id))) {
      await ctx.db.delete(view._id);
    }
    await ctx.db.delete(project._id);
    await ctx.scheduler.runAfter(0, internal.purge.project, { projectId: project._id });
    removed++;
  }
  return removed;
}

export const demo = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const userId = await userIdFor(ctx, args.email);
    const now = Date.now();
    let nodes = 0;
    const made: Id<"projects">[] = [];
    // Oldest first, so the first project is the most recently updated.
    for (const [i, outline] of [...DEMO_PROJECTS].reverse().entries()) {
      const projectId = await ctx.db.insert("projects", {
        userId,
        name: outline.title,
        updatedAt: now - (DEMO_PROJECTS.length - i) * 3_600_000,
      });
      nodes += await plant(ctx, userId, projectId, outline);
      made.unshift(projectId);
    }
    // Open them as tabs, newest first.
    for (const projectId of made) await openTab(ctx, userId, projectId);
    return { projects: made.length, nodes };
  },
});

/** Removes the demo projects (matched by name) and everything in them. */
export const clearDemo = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const userId = await userIdFor(ctx, args.email);
    return { removed: await removeNamed(ctx, userId, new Set(DEMO_PROJECTS.map((p) => p.title))) };
  },
});

/** Adds a project for recording (the Japan trip by default), opened as a tab. */
export const recording = internalMutation({
  args: { email: v.string(), project: recordingArg },
  handler: async (ctx, args) => {
    const userId = await userIdFor(ctx, args.email);
    const outline = RECORDINGS[args.project ?? "japan"];
    const projectId = await ctx.db.insert("projects", { userId, name: outline.title, updatedAt: Date.now() });
    const nodes = await plant(ctx, userId, projectId, outline);
    await openTab(ctx, userId, projectId);
    return { projectId, nodes };
  },
});

/** Removes a recording project (matched by name) and everything in it. */
export const clearRecording = internalMutation({
  args: { email: v.string(), project: recordingArg },
  handler: async (ctx, args) => {
    const userId = await userIdFor(ctx, args.email);
    return { removed: await removeNamed(ctx, userId, new Set([RECORDINGS[args.project ?? "japan"].title])) };
  },
});
