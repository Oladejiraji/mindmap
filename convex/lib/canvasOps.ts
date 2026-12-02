import { v, type Infer } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { documentEditValidator } from "./document";
import { documentOf } from "./documentRows";

/*
 * A suggestion's changes to the canvas, as a list of ops. The user accepts
 * all, some or none of them; accepting applies the kept ones in order, in
 * one transaction. More kinds of change (moving, arranging, deleting) are
 * more ops, with nothing else changing.
 */

/** A node an op points at: one that exists, or one an earlier `create` in the same suggestion makes. */
export const nodeRefValidator = v.union(v.object({ node: v.id("nodes") }), v.object({ ref: v.string() }));
export type NodeRef = Infer<typeof nodeRefValidator>;

export const canvasOpValidator = v.union(
  v.object({
    op: v.literal("create"),
    /** Names it for later ops in the same suggestion. */
    ref: v.string(),
    type: v.union(v.literal("chat"), v.literal("document")),
    title: v.string(),
    /** A new document's starting markdown. */
    content: v.string(),
    /** Where it goes, worked out when the suggestion is saved, so the preview is where it lands. */
    position: v.object({ x: v.number(), y: v.number() }),
  }),
  v.object({ op: v.literal("connect"), from: nodeRefValidator, to: nodeRefValidator }),
  v.object({
    op: v.literal("editDocument"),
    nodeId: v.id("nodes"),
    /** The document's version when the AI read it: if it's moved on, the edit is out of date. */
    baseVersion: v.number(),
    edits: v.array(documentEditValidator),
  }),
  v.object({
    op: v.literal("editLinkedDoc"),
    nodeId: v.id("nodes"),
    /** The doc's version when the AI read it: if it's moved on, the edit is out of date. */
    revision: v.string(),
    /** Edits to its numbered paragraphs (its copy's `editable` blocks). */
    edits: v.array(documentEditValidator),
  }),
);
export type CanvasOp = Infer<typeof canvasOpValidator>;

/** An op before it's placed: a create without its position yet. What the reply job hands over. */
export const unplacedOpValidator = v.union(
  canvasOpValidator.members[0].omit("position"),
  canvasOpValidator.members[1],
  canvasOpValidator.members[2],
  canvasOpValidator.members[3],
);
export type UnplacedOp = Infer<typeof unplacedOpValidator>;

export const suggestionStatusValidator = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("rejected"),
  /** A newer suggestion in the same thread replaced it before it was answered. */
  v.literal("superseded"),
);

export type SuggestionState = Doc<"suggestions">["status"] | "out_of_date";

/**
 * Where a suggestion stands: as stored, except a waiting one whose
 * edits (to a document, or a linked doc) were made against a version
 * that's since moved on is out of date (it can't be accepted, only
 * dismissed).
 */
export async function suggestionState(ctx: QueryCtx, suggestion: Doc<"suggestions">): Promise<SuggestionState> {
  if (suggestion.status !== "pending") return suggestion.status;
  for (const op of suggestion.ops) {
    if (op.op === "editDocument") {
      const document = await documentOf(ctx, op.nodeId);
      if (!document || document.version !== op.baseVersion) return "out_of_date";
    } else if (op.op === "editLinkedDoc") {
      const copy = await linkedCopyOf(ctx, op.nodeId);
      if (copy?.editable?.revisionId !== op.revision) return "out_of_date";
    }
  }
  return "pending";
}

/** A linked doc's copy (its markdown, and its editable paragraphs if it has them). */
export async function linkedCopyOf(ctx: QueryCtx, nodeId: Doc<"nodes">["_id"]) {
  return await ctx.db
    .query("linkedDocs")
    .withIndex("by_nodeId", (q) => q.eq("nodeId", nodeId))
    .unique();
}


/** Which ops are kept when `skipped` are left out: skipping a create also skips what connects to it. */
export function keptOps(ops: readonly CanvasOp[], skipped: readonly number[]): { op: CanvasOp; index: number }[] {
  const skip = new Set(skipped);
  const droppedRefs = new Set(
    ops.flatMap((op, i) => (op.op === "create" && skip.has(i) ? [op.ref] : [])),
  );
  const usesDropped = (ref: NodeRef) => "ref" in ref && droppedRefs.has(ref.ref);
  return ops
    .map((op, index) => ({ op, index }))
    .filter(({ op, index }) => !skip.has(index) && !(op.op === "connect" && (usesDropped(op.from) || usesDropped(op.to))));
}
