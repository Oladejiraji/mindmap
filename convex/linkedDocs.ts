import { ConvexError, v } from "convex/values";
import {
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
import { serviceValidator } from "./lib/connections/services";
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
 * service (Google…), if they have one: whoever refreshes it.
 */

/** A copy fetched this recently is fresh enough for a reply. */
const FRESH_MS = 60_000;
/** How many linked docs a reply fetches again, at most. */
const MAX_REFRESH = 10;

const fetchedValidator = v.union(
  v.object({ ok: v.literal(true), title: v.string(), content: v.string() }),
  v.object({ ok: v.literal(false), problem: v.string(), needsConnection: v.optional(serviceValidator) }),
);

/**
 * Reads a linked doc, with `owner`'s connection to the provider's service
 * for a private one. The token is only fetched if the doc isn't public.
 */
function fetchDoc(ctx: ActionCtx, owner: string, provider: ProviderName, externalId: string): Promise<Fetched> {
  const def = PROVIDERS[provider];
  const service = def.connection;
  return def.fetch(externalId, {
    accessToken: service ? () => accessTokenFor(ctx, owner, service) : undefined,
  });
}

/**
 * Adds a linked doc from a pasted link: where it was pasted on the canvas,
 * or beside the chat it was attached to in its composer, connected into
 * it. Throws, with why, if the link can't be read.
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
    const fetched = await fetchDoc(ctx, ctx.userId, link.provider, link.externalId);
    if (!fetched.ok) throw new ConvexError(fetched.problem);
    const nodeId: Id<"nodes"> = await ctx.runMutation(internal.linkedDocs.insert, {
      userId: ctx.userId,
      projectId: args.projectId,
      ...link,
      title: fetched.title,
      content: fetched.content,
      position: args.position,
      connectTo: args.connectTo,
    });
    return { nodeId, title: fetched.title };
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
    const result = await fetchDoc(ctx, owner, provider, externalId);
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
      // Only its owner can connect for it.
      needsConnection: node.userId === ctx.userId ? (copy.needsConnection ?? null) : null,
    };
  },
});

/**
 * Fetches again every linked doc a reply is about to read whose copy
 * isn't fresh, all at once. A failure keeps the copy from before.
 */
export async function refreshUpstream(ctx: ActionCtx, nodeId: Id<"nodes">): Promise<void> {
  const stale = await ctx.runQuery(internal.linkedDocs.stale, { nodeId, before: Date.now() - FRESH_MS });
  await Promise.all(
    stale.map(async (doc) => {
      const result = await fetchDoc(ctx, doc.owner, doc.provider, doc.externalId);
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
    content: v.string(),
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
    await writeCopy(ctx, nodeId, { ok: true, title: args.title, content: args.content });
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

/** The linked docs upstream of a node whose copy was fetched before `before`. */
export const stale = internalQuery({
  args: { nodeId: v.id("nodes"), before: v.number() },
  handler: async (ctx, args) => {
    const docs: { nodeId: Id<"nodes">; owner: string; provider: ProviderName; externalId: string }[] = [];
    for (const node of await walkUpstream(ctx, args.nodeId)) {
      if (node.data.type !== "linkedDoc" || docs.length >= MAX_REFRESH) continue;
      const copy = await copyOf(ctx, node._id);
      if (copy && copy.fetchedAt < args.before) {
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
    const content = result.content.slice(0, MAX_DOCUMENT);
    await ctx.db.patch(copy._id, {
      ...(content !== copy.content && { content }),
      fetchedAt: Date.now(),
      problem: undefined,
      needsConnection: undefined,
    });
  } else {
    await ctx.db.patch(copy._id, { problem: result.problem, needsConnection: result.needsConnection });
  }
}

