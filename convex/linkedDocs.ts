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
import { accessNeedValidator } from "./lib/connections/services";
import { parseLink, PROVIDERS, providerValidator, type Fetched, type ProviderName } from "./lib/integrations";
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
  v.object({ ok: v.literal(true), title: v.string(), content: v.string() }),
  v.object({ ok: v.literal(false), problem: v.string(), needs: v.optional(accessNeedValidator) }),
);

/**
 * Reads linked docs, with each owner's connection to the provider's
 * service for a private one. A token is only fetched if a doc isn't
 * public, and once per owner and service however many docs need it, so
 * docs read together don't each refresh an expired one.
 */
function docReader(ctx: ActionCtx) {
  const tokens = new Map<string, Promise<string | null>>();
  return (owner: string, provider: ProviderName, externalId: string): Promise<Fetched> => {
    const def = PROVIDERS[provider];
    const service = def.connection;
    return def.fetch(externalId, {
      accessToken: service
        ? () => {
            const key = `${owner}:${service}`;
            if (!tokens.has(key)) tokens.set(key, accessTokenFor(ctx, owner, service));
            return tokens.get(key)!;
          }
        : undefined,
    });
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
    const fetched = await docReader(ctx)(ctx.userId, link.provider, link.externalId);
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
    const { owner, provider, externalId } = await ctx.runQuery(internal.linkedDocs.sourceOf, {
      userId: ctx.userId,
      nodeId: args.nodeId,
    });
    const result = await docReader(ctx)(owner, provider, externalId);
    await ctx.runMutation(internal.linkedDocs.write, { nodeId: args.nodeId, result });
    return null;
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
      const result = await read(doc.owner, doc.provider, doc.externalId);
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
    return { owner: node.userId, provider: node.data.provider, externalId: node.data.externalId };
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

/**
 * Reads again `userId`'s linked docs that were waiting on them, after they
 * connect a service. Scheduled by connections.finish.
 */
export const refreshWaiting = internalAction({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const waiting = await ctx.runQuery(internal.linkedDocs.waitingOf, { userId: args.userId });
    const read = docReader(ctx);
    await Promise.all(
      waiting.map(async (doc) => {
        const result = await read(args.userId, doc.provider, doc.externalId);
        await ctx.runMutation(internal.linkedDocs.write, { nodeId: doc.nodeId, result });
      }),
    );
    return null;
  },
});

/** `userId`'s linked docs waiting on them to connect or switch account. */
export const waitingOf = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const docs: { nodeId: Id<"nodes">; provider: ProviderName; externalId: string }[] = [];
    for await (const copy of ctx.db.query("linkedDocs").withIndex("by_userId", (q) => q.eq("userId", args.userId))) {
      if (!copy.needs) continue;
      const node = await ctx.db.get(copy.nodeId);
      if (node && !node.deletedAt && node.data.type === "linkedDoc") {
        docs.push({ nodeId: node._id, provider: node.data.provider, externalId: node.data.externalId });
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
    const docs: { nodeId: Id<"nodes">; owner: string; provider: ProviderName; externalId: string }[] = [];
    for (const node of await walkUpstream(ctx, args.nodeId)) {
      if (node.data.type !== "linkedDoc" || docs.length >= MAX_REFRESH) continue;
      const copy = await copyOf(ctx, node._id);
      // Tried recently, read or not, it isn't tried again yet.
      if (copy && Math.max(copy.fetchedAt, copy.triedAt ?? 0) < args.before) {
        docs.push({ nodeId: node._id, owner: node.userId, provider: node.data.provider, externalId: node.data.externalId });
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
    });
  } else {
    await ctx.db.patch(copy._id, { problem: result.problem, needs: result.needs, triedAt: Date.now() });
  }
}

