import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { findNode, requireNode, requireProject } from "./lib/access";
import { internal } from "./_generated/api";
import { keptOps, linkedCopyOf, suggestionState, type CanvasOp, type NodeRef, type SuggestionState } from "./lib/canvasOps";
import {
  applyEdits,
  describeBlockEdits,
  describeEdits,
  DocumentEditError,
  previewEdits,
  type DocumentChange,
  type PreviewBlock,
} from "./lib/document";
import type { AccessNeed } from "./lib/connections/services";
import { PROVIDERS } from "./lib/integrations";
import { documentOf, writeDocument } from "./lib/documentRows";
import { userMutation, userQuery } from "./lib/functions";
import { checkConnection, insertNode } from "./lib/graph";

/*
 * What the AI suggested in a node's thread: changes to the canvas (new
 * nodes, connections, document edits). The user accepts all, some or none
 * of a suggestion's changes, or rejects it. Accepting applies the kept
 * changes in one transaction, so the canvas never ends up half-changed.
 * Edits to a linked doc (a Google Doc…) are applied right after, at the
 * provider (linkedDocs.applyEdits); `applied` says how that went.
 */

/** One change in a suggestion, as the user sees it in the chat. */
export type ChangeView =
  | {
      index: number;
      kind: "create";
      type: "chat" | "document";
      title: string;
      /** Connected to the chat that suggested it: it reads the new node, or the new node reads it. */
      linked?: "readsIt" | "readsChat";
    }
  | { index: number; kind: "connect"; from: string; to: string }
  | {
      index: number;
      kind: "edit";
      title: string;
      changes: DocumentChange[];
      /** Edits to a linked doc: the service they're applied with, which must allow editing. */
      service?: AccessNeed["service"];
    };

export type SuggestionView = {
  _id: Id<"suggestions">;
  messageId: Id<"messages">;
  reason: string;
  state: SuggestionState;
  /** Its changes, while it can still be accepted. */
  changes: ChangeView[] | null;
  /** Accepted in part: how many of its changes were kept. */
  kept?: { count: number; of: number };
  /** Its accepted edits to linked docs, being applied at the provider, or how that went. */
  applied?: Doc<"suggestions">["applied"];
};

const MAX_SUGGESTIONS = 500;

/** A thread's suggestions, for showing under the replies that made them. */
export const listByNode = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args): Promise<SuggestionView[]> => {
    const node = await findNode(ctx, args.nodeId);
    if (!node) return [];
    const suggestions = (
      await ctx.db
        .query("suggestions")
        .withIndex("by_nodeId_and_status", (q) => q.eq("nodeId", node._id))
        .take(MAX_SUGGESTIONS)
    ).sort((a, b) => a._creationTime - b._creationTime); // The index groups them by status: oldest first instead.
    const views: SuggestionView[] = [];
    for (const suggestion of suggestions) {
      const state = await suggestionState(ctx, suggestion);
      // Counted as the user saw them: a folded connection is part of its new node.
      const folded = suggestion.ops.filter((op) => foldInto(op, node._id)).length;
      const kept = keptOps(suggestion.ops, suggestion.skipped ?? []).filter(({ op }) => !foldInto(op, node._id)).length;
      const total = suggestion.ops.length - folded;
      views.push({
        _id: suggestion._id,
        messageId: suggestion.messageId,
        reason: suggestion.reason,
        state,
        changes: state === "pending" ? await describe(ctx, suggestion.ops, node._id) : null,
        ...(state === "accepted" && kept < total && { kept: { count: kept, of: total } }),
        ...(suggestion.applied && { applied: suggestion.applied }),
      });
    }
    return views;
  },
});

/** What a waiting suggestion would do, for previewing it on the canvas. */
export type PendingView = {
  suggestionId: Id<"suggestions">;
  nodeId: Id<"nodes">;
  reason: string;
  creates: { index: number; ref: string; type: "chat" | "document"; title: string; content: string; position: { x: number; y: number } }[];
  connects: { index: number; from: NodeRef; to: NodeRef }[];
  /** Each edited document as it would be, block by block. */
  edits: { index: number; nodeId: Id<"nodes">; preview: PreviewBlock[] }[];
};

/** Every suggestion waiting for an answer in a project, for the canvas's previews. Out-of-date ones are left out. */
export const pendingByProject = userQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args): Promise<PendingView[]> => {
    await requireProject(ctx, args.projectId);
    const pending = await ctx.db
      .query("suggestions")
      .withIndex("by_projectId_and_status", (q) => q.eq("projectId", args.projectId).eq("status", "pending"))
      .take(100);
    const views: PendingView[] = [];
    for (const suggestion of pending) {
      if ((await suggestionState(ctx, suggestion)) !== "pending") continue;
      const view: PendingView = { suggestionId: suggestion._id, nodeId: suggestion.nodeId, reason: suggestion.reason, creates: [], connects: [], edits: [] };
      for (const [index, op] of suggestion.ops.entries()) {
        if (op.op === "create") view.creates.push({ index, ...op });
        else if (op.op === "connect") view.connects.push({ index, from: op.from, to: op.to });
        // A linked doc has no copy on the canvas to preview edits in.
        else if (op.op === "editDocument") {
          const document = await documentOf(ctx, op.nodeId);
          if (document) view.edits.push({ index, nodeId: op.nodeId, preview: previewEdits(document.content, op.edits) });
        }
      }
      views.push(view);
    }
    return views;
  },
});

/** What accepting did, so undo can take it back. */
export type Accepted = {
  created: Id<"nodes">[];
  edges: Id<"edges">[];
  /** Each edited document as it was before, and after. */
  documents: { nodeId: Id<"nodes">; before: string; after: string }[];
};

export const accept = userMutation({
  args: {
    suggestionId: v.id("suggestions"),
    /** Changes to leave out (indices into its ops): accepting in part. */
    skip: v.optional(v.array(v.number())),
  },
  handler: async (ctx, args): Promise<Accepted> => {
    const { suggestion, node } = await requireSuggestion(ctx, args.suggestionId);
    if (suggestion.status !== "pending") throw new ConvexError("This suggestion was already answered");
    const skip = [...new Set(args.skip ?? [])];
    const kept = keptOps(suggestion.ops, skip);
    if (kept.length === 0) throw new ConvexError("Every change is left out: reject the suggestion instead");

    // Every edit kept must still apply to the document as it is now.
    for (const { op } of kept) {
      if (op.op === "editDocument") {
        const document = await documentOf(ctx, op.nodeId);
        if (!document || document.version !== op.baseVersion) {
          throw new ConvexError({ code: "OUT_OF_DATE", message: "A document changed since this was suggested" });
        }
      } else if (op.op === "editLinkedDoc") {
        const linked = await ctx.db.get(op.nodeId);
        const copy = await linkedCopyOf(ctx, op.nodeId);
        if (!linked || linked.deletedAt || copy?.editable?.revisionId !== op.revision) {
          throw new ConvexError({ code: "OUT_OF_DATE", message: "A document changed since this was suggested" });
        }
        // They're made with its owner's account (see the collaboration review).
        if (linked.userId !== ctx.userId) throw new ConvexError("Only the doc's owner can apply edits to it");
      }
    }

    const accepted: Accepted = { created: [], edges: [], documents: [] };
    const made = new Map<string, Id<"nodes">>();
    for (const { op } of kept) {
      if (op.op === "create") {
        const id = await insertNode(ctx, {
          projectId: node.projectId,
          userId: ctx.userId,
          title: op.title,
          position: op.position,
          data: { type: op.type },
        });
        if (op.type === "document" && op.content) {
          const document = await documentOf(ctx, id);
          if (document) await writeDocument(ctx, document, op.content);
        }
        made.set(op.ref, id);
        accepted.created.push(id);
      } else if (op.op === "connect") {
        const edge = await connect(ctx, made, op.from, op.to);
        if (edge) accepted.edges.push(edge);
      } else if (op.op === "editLinkedDoc") {
        // Applied at the provider right after (below).
        continue;
      } else {
        const document = (await documentOf(ctx, op.nodeId))!;
        let content;
        try {
          content = applyEdits(document.content, op.edits);
        } catch (err) {
          if (err instanceof DocumentEditError) throw new ConvexError(err.message);
          throw err;
        }
        accepted.documents.push({ nodeId: op.nodeId, before: document.content, after: content });
        await writeDocument(ctx, document, content);
      }
    }

    const toApply = kept.some(({ op }) => op.op === "editLinkedDoc");
    await ctx.db.patch(suggestion._id, {
      status: "accepted",
      ...(skip.length > 0 && { skipped: skip }),
      ...(toApply && { applied: { state: "applying" as const } }),
    });
    if (toApply) await ctx.scheduler.runAfter(0, internal.linkedDocs.applyEdits, { suggestionId: suggestion._id });
    await ctx.db.patch(node.projectId, { updatedAt: Date.now() });
    return accepted;
  },
});

/** Rejects a suggestion, or dismisses one that's out of date. */
export const reject = userMutation({
  args: { suggestionId: v.id("suggestions") },
  handler: async (ctx, args) => {
    const { suggestion } = await requireSuggestion(ctx, args.suggestionId);
    if (suggestion.status !== "pending") throw new ConvexError("This suggestion was already answered");
    await ctx.db.patch(suggestion._id, { status: "rejected" });
    return null;
  },
});

async function requireSuggestion(
  ctx: MutationCtx & { userId: string },
  suggestionId: Id<"suggestions">,
): Promise<{ suggestion: Doc<"suggestions">; node: Doc<"nodes"> }> {
  const suggestion = await ctx.db.get(suggestionId);
  if (!suggestion) throw new ConvexError({ code: "NOT_FOUND", message: "Not found" });
  const { node } = await requireNode(ctx, suggestion.nodeId);
  return { suggestion, node };
}

/**
 * Connects two nodes a suggestion names. A connection that's no longer
 * allowed (an end was deleted, or it would now make a loop) is left out
 * rather than failing the rest.
 */
async function connect(
  ctx: MutationCtx & { userId: string },
  made: Map<string, Id<"nodes">>,
  fromRef: NodeRef,
  toRef: NodeRef,
): Promise<Id<"edges"> | null> {
  const id = (ref: NodeRef) => ("node" in ref ? ref.node : made.get(ref.ref));
  const fromId = id(fromRef);
  const toId = id(toRef);
  const [from, to] = await Promise.all([fromId && ctx.db.get(fromId), toId && ctx.db.get(toId)]);
  if (!from || !to) return null;
  try {
    await checkConnection(ctx, from, to);
  } catch {
    return null;
  }
  return await ctx.db.insert("edges", { projectId: from.projectId, userId: ctx.userId, from: from._id, to: to._id });
}

/**
 * A connection between a new node and the chat that suggested it: part of
 * the new node, not a change of its own ("this chat reads it"). Skipping
 * the node drops it too (keptOps).
 */
function foldInto(op: CanvasOp, chatId: Id<"nodes">): { ref: string; linked: "readsIt" | "readsChat" } | null {
  if (op.op !== "connect") return null;
  if ("ref" in op.from && "node" in op.to && op.to.node === chatId) return { ref: op.from.ref, linked: "readsIt" };
  if ("node" in op.from && op.from.node === chatId && "ref" in op.to) return { ref: op.to.ref, linked: "readsChat" };
  return null;
}

/** A suggestion's changes in words, naming nodes by title, with connections to `chatId` folded into their new nodes. */
async function describe(ctx: QueryCtx, ops: CanvasOp[], chatId: Id<"nodes">): Promise<ChangeView[]> {
  const titles = new Map(ops.flatMap((op) => (op.op === "create" ? [[op.ref, op.title] as const] : [])));
  const title = async (ref: NodeRef) => ("ref" in ref ? (titles.get(ref.ref) ?? ref.ref) : ((await ctx.db.get(ref.node))?.title ?? "A node"));
  const links = new Map(ops.flatMap((op) => {
    const fold = foldInto(op, chatId);
    return fold ? [[fold.ref, fold.linked] as const] : [];
  }));
  const views: ChangeView[] = [];
  for (const [index, op] of ops.entries()) {
    if (op.op === "create") {
      const linked = links.get(op.ref);
      views.push({ index, kind: "create", type: op.type, title: op.title, ...(linked && { linked }) });
    } else if (foldInto(op, chatId)) continue;
    else if (op.op === "connect") views.push({ index, kind: "connect", from: await title(op.from), to: await title(op.to) });
    else if (op.op === "editLinkedDoc") {
      const copy = await linkedCopyOf(ctx, op.nodeId);
      const node = await ctx.db.get(op.nodeId);
      const blocks = copy?.editable?.blocks.map((block) => block.text);
      const service = node?.data.type === "linkedDoc" ? PROVIDERS[node.data.provider].connection : undefined;
      views.push({
        index,
        kind: "edit",
        title: await title({ node: op.nodeId }),
        changes: blocks ? describeBlockEdits(blocks, op.edits) : [],
        ...(service && { service }),
      });
    } else {
      const document = await documentOf(ctx, op.nodeId);
      views.push({
        index,
        kind: "edit",
        title: await title({ node: op.nodeId }),
        changes: document ? describeEdits(document.content, op.edits) : [],
      });
    }
  }
  return views;
}
