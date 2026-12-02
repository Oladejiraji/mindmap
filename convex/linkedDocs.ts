import { ConvexError, v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { accessTokenFor } from "./connections";
import { findNode, requireNode, requireProject } from "./lib/access";
import { attacher } from "./lib/attach";
import { walkUpstream } from "./lib/context";
import { userAction, userQuery } from "./lib/functions";
import { insertNode, positionValidator } from "./lib/graph";
import { accessNeedValidator, SERVICES } from "./lib/connections/services";
import { keptOps } from "./lib/canvasOps";
import { editableDocValidator, parseLink, PROVIDERS, providerValidator, type Fetched, type ProviderName } from "./lib/integrations";
import { DEFAULT_SIZES } from "./lib/nodeSizes";
import { MAX_DOCUMENT, MAX_TITLE, UNTITLED } from "./lib/validation";

/*
 * Linked docs: a page from somewhere else (a Google Doc…) on the canvas,
 * read-only. Adding one fetches it first, so a link that can't be read
 * makes no node. Its copy is fetched again from its card (refresh) and
 * before a reply reads it (refreshUpstream), so the chat reads the latest.
 * Fetching happens in actions; providers are in lib/integrations. A
 * private doc is read with its owner's connection to the provider's
 * service (Google…), if they have one: whoever refreshes it. One its
 * owner can't read yet (not connected, or the account can't open it)
 * still gets its node, waiting, titled by what it is ("Google Doc"), and
 * is read when they connect (`refreshWaiting`).
 */

/** A copy fetched this recently is fresh enough for a reply. */
const FRESH_MS = 60_000;
/** How many linked docs a reply fetches again, at most. */
const MAX_REFRESH = 10;

const fetchedValidator = v.union(
  v.object({
    ok: v.literal(true),
    title: v.string(),
    content: v.string(),
    editable: v.optional(editableDocValidator),
    editProblem: v.optional(v.string()),
  }),
  v.object({ ok: v.literal(false), problem: v.string(), needs: v.optional(accessNeedValidator) }),
);

/** Where a linked doc is from, whose it is, and whether they've asked to edit it. */
type DocSource = { owner: string; provider: ProviderName; externalId: string; editing?: boolean };

/**
 * Reads linked docs. A public one is read without anyone's token, unless
 * its owner has asked to edit it; a private one (or one being edited)
 * with its owner's connection to the provider's service. A token is
 * fetched only if needed, and once per owner and service however many
 * docs need it, so docs read together don't each refresh an expired one.
 */
function docReader(ctx: ActionCtx) {
  const tokens = new Map<string, Promise<string | null>>();
  return ({ owner, provider, externalId, editing }: DocSource): Promise<Fetched> => {
    const def = PROVIDERS[provider];
    const service = def.connection;
    const token = () => {
      const key = `${owner}:${service}`;
      if (!tokens.has(key)) tokens.set(key, service ? accessTokenFor(ctx, owner, service) : Promise.resolve(null));
      return tokens.get(key)!;
    };
    return def.fetch(externalId, { accessToken: service ? token : undefined, editing });
  };
}

/**
 * Adds a linked doc from a pasted link: where it was pasted on the canvas,
 * or beside the chat it was attached to in its composer, connected into
 * it. One its owner could read by connecting is added waiting; one that
 * can't be read at all (gone, or unreachable) throws, with why.
 */
export const add = userAction({
  args: {
    projectId: v.id("projects"),
    url: v.string(),
    position: v.optional(positionValidator),
    connectTo: v.optional(v.id("nodes")),
  },
  handler: async (ctx, args): Promise<{ nodeId: Id<"nodes">; title: string }> => {
    const link = parseLink(args.url);
    if (!link) throw new ConvexError("That isn't a link Mindmap can read");
    // Before fetching, so a refused add reaches nowhere.
    await ctx.runQuery(internal.linkedDocs.checkProject, { userId: ctx.userId, projectId: args.projectId });
    const fetched = await docReader(ctx)({ owner: ctx.userId, ...link });
    if (!fetched.ok && !fetched.needs) throw new ConvexError(fetched.problem);
    const title = fetched.ok ? fetched.title : PROVIDERS[link.provider].noun;
    const nodeId: Id<"nodes"> = await ctx.runMutation(internal.linkedDocs.insert, {
      userId: ctx.userId,
      projectId: args.projectId,
      ...link,
      title,
      result: fetched,
      position: args.position,
      connectTo: args.connectTo,
    });
    return { nodeId, title };
  },
});

/** Fetches a linked doc again, from its card. A failure is shown on the card; the copy from before stays. */
export const refresh = userAction({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args): Promise<null> => {
    const source = await ctx.runQuery(internal.linkedDocs.sourceOf, { userId: ctx.userId, nodeId: args.nodeId });
    const result = await docReader(ctx)(source);
    await ctx.runMutation(internal.linkedDocs.write, { nodeId: args.nodeId, result });
    return null;
  },
});

/**
 * Its owner asked to edit these linked docs (a reply needed edit access):
 * from now on they're read through their connection, public or not, so
 * they're editable. Read again now, so they're ready to ask again.
 */
export const markEditing = internalMutation({
  args: {
    nodeIds: v.array(v.id("nodes")),
    /** Whose chat asked: only their own docs switch (someone else's are read as that someone). */
    owner: v.string(),
  },
  handler: async (ctx, args) => {
    let refresh = false;
    for (const nodeId of args.nodeIds) {
      const copy = await copyOf(ctx, nodeId);
      if (!copy || copy.userId !== args.owner) continue;
      if (!copy.editing) await ctx.db.patch(copy._id, { editing: true });
      if (!copy.editable) refresh = true;
    }
    if (refresh) await ctx.scheduler.runAfter(0, internal.linkedDocs.refreshWaiting, { userId: args.owner });
    return null;
  },
});

/**
 * Where each of `nodeIds` stands for editing, for the card asking to edit
 * them: ready, still being read as its owner, couldn't be (why), or not
 * the user's to edit.
 */
export const editStateOf = userQuery({
  args: { nodeIds: v.array(v.id("nodes")) },
  handler: async (ctx, args) => {
    const states: { nodeId: Id<"nodes">; state: "ready" | "pending" | "failed" | "notYours"; problem?: string }[] = [];
    for (const nodeId of args.nodeIds.slice(0, MAX_REFRESH)) {
      const node = await ctx.db.get(nodeId);
      if (!node || node.deletedAt) continue;
      if (node.userId !== ctx.userId) {
        states.push({ nodeId, state: "notYours" });
        continue;
      }
      const copy = await copyOf(ctx, nodeId);
      if (copy?.editable) states.push({ nodeId, state: "ready" });
      else if (copy?.editing && !copy.problem && !copy.editProblem) states.push({ nodeId, state: "pending" });
      else states.push({ nodeId, state: "failed", problem: copy?.editProblem ?? copy?.problem ?? "Ask again to edit it." });
    }
    return states;
  },
});

/** A linked doc's copy, for its card; null once it's deleted. */
export const get = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const node = await findNode(ctx, args.nodeId);
    if (!node || node.data.type !== "linkedDoc") return null;
    const copy = await copyOf(ctx, node._id);
    if (!copy) return null;
    return {
      content: copy.content,
      fetchedAt: copy.fetchedAt,
      problem: copy.problem ?? null,
      // Only its owner can act on it.
      needs: node.userId === ctx.userId ? (copy.needs ?? null) : null,
    };
  },
});

/**
 * Which of `nodeIds` are linked docs of the user's waiting on them
 * (connect, or switch account): for the connect card above the composer
 * and under a message. Live, so the card goes once they're read.
 */
export const waiting = userQuery({
  args: { nodeIds: v.array(v.id("nodes")) },
  handler: async (ctx, args) => {
    const docs = [];
    for (const nodeId of args.nodeIds.slice(0, MAX_REFRESH)) {
      // Only its owner can act on it, so only their own docs: others' are skipped, not refused.
      const node = await ctx.db.get(nodeId);
      if (!node || node.deletedAt || node.data.type !== "linkedDoc" || node.userId !== ctx.userId) continue;
      const copy = await copyOf(ctx, node._id);
      if (copy?.needs) docs.push({ nodeId: node._id, title: node.title, provider: node.data.provider, externalId: node.data.externalId, needs: copy.needs });
    }
    return docs;
  },
});

/**
 * Fetches again every linked doc a reply is about to read whose copy
 * isn't fresh, all at once. A failure keeps the copy from before.
 */
export async function refreshUpstream(ctx: ActionCtx, nodeId: Id<"nodes">): Promise<void> {
  const stale = await ctx.runQuery(internal.linkedDocs.stale, { nodeId, before: Date.now() - FRESH_MS });
  const read = docReader(ctx);
  await Promise.all(
    stale.map(async (doc) => {
      const result = await read(doc);
      await ctx.runMutation(internal.linkedDocs.write, { nodeId: doc.nodeId, result });
    }),
  );
}

// ---------------------------------------------------------------------------
// Internal: the actions' reads and writes

/** Checks the project before fetching. */
export const checkProject = internalQuery({
  args: { userId: v.string(), projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject({ ...ctx, userId: args.userId }, args.projectId);
    return null;
  },
});

/** Checks the node before fetching it again; returns where it's from. */
export const sourceOf = internalQuery({
  args: { userId: v.string(), nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node } = await requireNode({ ...ctx, userId: args.userId }, args.nodeId);
    if (node.data.type !== "linkedDoc") throw new ConvexError("Not a linked doc");
    const copy = await copyOf(ctx, node._id);
    return { owner: node.userId, provider: node.data.provider, externalId: node.data.externalId, editing: copy?.editing ?? false };
  },
});

export const insert = internalMutation({
  args: {
    userId: v.string(),
    projectId: v.id("projects"),
    provider: providerValidator,
    externalId: v.string(),
    title: v.string(),
    result: fetchedValidator,
    position: v.optional(positionValidator),
    connectTo: v.optional(v.id("nodes")),
  },
  handler: async (ctx, args) => {
    const access = { ...ctx, userId: args.userId };
    await requireProject(access, args.projectId);
    const attach = await attacher(access, args.projectId, args.connectTo);
    const nodeId = await insertNode(ctx, {
      projectId: args.projectId,
      userId: args.userId,
      title: args.title.trim().slice(0, MAX_TITLE) || UNTITLED,
      position: attach.position(args.position, DEFAULT_SIZES.linkedDoc),
      data: { type: "linkedDoc", provider: args.provider, externalId: args.externalId },
    });
    await writeCopy(ctx, nodeId, args.result);
    await attach.connect(nodeId);
    await ctx.db.patch(args.projectId, { updatedAt: Date.now() });
    return nodeId;
  },
});

export const write = internalMutation({
  args: { nodeId: v.id("nodes"), result: fetchedValidator },
  handler: async (ctx, args) => {
    await writeCopy(ctx, args.nodeId, args.result);
    return null;
  },
});

/** Why accepted edits to a linked doc weren't applied, when it isn't the provider saying so. */
const OUT_OF_DATE = "The doc changed since this was suggested. Ask again for edits to the latest version.";

/**
 * Applies a suggestion's accepted edits to linked docs at their
 * providers, as each doc's owner, then reads each again so the copy (and
 * what the AI reads) is the new version. Records how it went on the
 * suggestion. Scheduled by suggestions.accept.
 */
export const applyEdits = internalAction({
  args: { suggestionId: v.id("suggestions") },
  handler: async (ctx, args) => {
    const work = await ctx.runQuery(internal.linkedDocs.editsToApply, args);
    const read = docReader(ctx);
    const applied: string[] = [];
    const failed: { title: string; problem: string }[] = [];
    for (const item of work) {
      // Each doc on its own, and anything that throws is a doc not applied: the outcome is always recorded.
      try {
        const def = PROVIDERS[item.provider];
        if (!def.edit || !def.connection || !item.editable) {
          failed.push({ title: item.title, problem: OUT_OF_DATE });
          continue;
        }
        const token = await accessTokenFor(ctx, item.owner, def.connection);
        if (!token) {
          failed.push({ title: item.title, problem: `Connect ${SERVICES[def.connection].label} (Settings, Connections), then ask again.` });
          continue;
        }
        const result = await def.edit(item.externalId, item.editable, item.edits, token);
        if (!result.ok) {
          failed.push({ title: item.title, problem: result.problem });
          continue;
        }
        applied.push(item.title);
        await ctx.runMutation(internal.linkedDocs.write, { nodeId: item.nodeId, result: await read({ ...item, editing: true }) });
      } catch (err) {
        console.error("[linkedDocs] applying edits failed:", err instanceof Error ? err.message : "unknown");
        failed.push({ title: item.title, problem: "Something went wrong. Ask again." });
      }
    }
    await ctx.runMutation(internal.linkedDocs.finishApplying, {
      suggestionId: args.suggestionId,
      ...(failed.length > 0 && { problem: applyProblem(applied, failed) }),
    });
    return null;
  },
});

/**
 * Why a suggestion's edits weren't all applied: the problem, or with
 * several docs, which were applied and why each of the rest wasn't.
 */
function applyProblem(applied: string[], failed: { title: string; problem: string }[]): string {
  if (applied.length === 0 && failed.length === 1) return failed[0].problem;
  const parts = [
    ...(applied.length > 0 ? [`Applied to ${applied.join(" and ")}.`] : []),
    ...failed.map((doc) => `${doc.title}: ${doc.problem}`),
  ];
  return parts.join(" ");
}

/** A suggestion's accepted edits to linked docs, each with its doc's owner, and its paragraphs as read if they're still the version edited. */
export const editsToApply = internalQuery({
  args: { suggestionId: v.id("suggestions") },
  handler: async (ctx, args) => {
    const suggestion = await ctx.db.get(args.suggestionId);
    if (!suggestion) return [];
    const items = [];
    for (const { op } of keptOps(suggestion.ops, suggestion.skipped ?? [])) {
      if (op.op !== "editLinkedDoc") continue;
      const node = await ctx.db.get(op.nodeId);
      if (!node || node.deletedAt || node.data.type !== "linkedDoc") continue;
      const copy = await copyOf(ctx, op.nodeId);
      items.push({
        nodeId: node._id,
        title: node.title,
        owner: node.userId,
        provider: node.data.provider,
        externalId: node.data.externalId,
        edits: op.edits,
        editable: copy?.editable?.revisionId === op.revision ? copy.editable : null,
      });
    }
    return items;
  },
});

export const finishApplying = internalMutation({
  args: { suggestionId: v.id("suggestions"), problem: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get(args.suggestionId))) return null;
    await ctx.db.patch(args.suggestionId, {
      applied: args.problem ? { state: "failed", problem: args.problem } : { state: "done" },
    });
    return null;
  },
});

/**
 * Reads again `userId`'s linked docs that were waiting on them: ones they
 * couldn't read, and ones they've asked to edit that aren't editable yet.
 * Scheduled once they connect (connections.finish), and once they ask to
 * edit (finishStreamingMessage).
 */
export const refreshWaiting = internalAction({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const waiting = await ctx.runQuery(internal.linkedDocs.waitingOf, { userId: args.userId });
    const read = docReader(ctx);
    await Promise.all(
      waiting.map(async (doc) => {
        const result = await read(doc);
        await ctx.runMutation(internal.linkedDocs.write, { nodeId: doc.nodeId, result });
      }),
    );
    return null;
  },
});

/** `userId`'s linked docs waiting on them: to connect or switch account, or asked to edit and not editable yet. */
export const waitingOf = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const docs: (DocSource & { nodeId: Id<"nodes"> })[] = [];
    for await (const copy of ctx.db.query("linkedDocs").withIndex("by_userId", (q) => q.eq("userId", args.userId))) {
      if (!copy.needs && !(copy.editing && !copy.editable)) continue;
      const node = await ctx.db.get(copy.nodeId);
      if (node && !node.deletedAt && node.data.type === "linkedDoc") {
        docs.push({
          nodeId: node._id,
          owner: node.userId,
          provider: node.data.provider,
          externalId: node.data.externalId,
          editing: copy.editing ?? false,
        });
      }
      if (docs.length >= MAX_REFRESH) break;
    }
    return docs;
  },
});

/** The linked docs upstream of a node last fetched, or tried, before `before`. */
export const stale = internalQuery({
  args: { nodeId: v.id("nodes"), before: v.number() },
  handler: async (ctx, args) => {
    const docs: (DocSource & { nodeId: Id<"nodes"> })[] = [];
    for (const node of await walkUpstream(ctx, args.nodeId)) {
      if (node.data.type !== "linkedDoc" || docs.length >= MAX_REFRESH) continue;
      const copy = await copyOf(ctx, node._id);
      // Tried recently, read or not, it isn't tried again yet.
      if (copy && Math.max(copy.fetchedAt, copy.triedAt ?? 0) < args.before) {
        docs.push({
          nodeId: node._id,
          owner: node.userId,
          provider: node.data.provider,
          externalId: node.data.externalId,
          editing: copy.editing ?? false,
        });
      }
    }
    return docs;
  },
});

async function copyOf(ctx: QueryCtx, nodeId: Id<"nodes">) {
  return await ctx.db
    .query("linkedDocs")
    .withIndex("by_nodeId", (q) => q.eq("nodeId", nodeId))
    .unique();
}

/**
 * Saves a fetch: the new copy, or, if it failed, why (keeping the copy
 * from before). An unchanged copy only moves `fetchedAt`, so the search
 * index and anything reading the text aren't woken for nothing.
 */
/** The most paragraphs, and text, a linked doc can have and still be edited: past these it's read-only, so its row stays within Convex's limits. */
const MAX_EDITABLE_BLOCKS = 3000;
const TOO_BIG = "This doc is too long for Mindmap to edit.";

function fitsEditable(editable: NonNullable<Extract<Fetched, { ok: true }>["editable"]>): boolean {
  const chars = editable.blocks.reduce((sum, block) => sum + block.text.length, editable.before.length + editable.after.length);
  return editable.blocks.length <= MAX_EDITABLE_BLOCKS && chars <= MAX_DOCUMENT;
}

async function writeCopy(ctx: MutationCtx, nodeId: Id<"nodes">, result: Fetched) {
  const copy = await copyOf(ctx, nodeId);
  if (!copy) return;
  if (result.ok) {
    // Added before it could be read: it gets its real title now.
    const node = await ctx.db.get(nodeId);
    if (node?.data.type === "linkedDoc" && node.title === PROVIDERS[node.data.provider].noun && result.title.trim()) {
      await ctx.db.patch(nodeId, { title: result.title.trim().slice(0, MAX_TITLE) });
    }
    const content = result.content.slice(0, MAX_DOCUMENT);
    await ctx.db.patch(copy._id, {
      ...(content !== copy.content && { content }),
      fetchedAt: Date.now(),
      problem: undefined,
      needs: undefined,
      triedAt: Date.now(),
      editable: result.editable && fitsEditable(result.editable) ? result.editable : undefined,
      editProblem: result.editable && !fitsEditable(result.editable) ? TOO_BIG : result.editProblem,
    });
  } else {
    await ctx.db.patch(copy._id, { problem: result.problem, needs: result.needs, triedAt: Date.now() });
  }
}

