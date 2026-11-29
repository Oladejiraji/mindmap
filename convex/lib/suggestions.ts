import type { TypedToolCall } from "ai";
import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { CanvasOp, NodeRef, UnplacedOp } from "./canvasOps";
import type { PromptContext } from "./context";
import { applyEdits, DocumentEditError } from "./document";
import { DEFAULT_SIZES } from "./nodeSizes";
import { chatTools, MAX_NEW_NODES, PROPOSE_TOOL } from "./tools";

/*
 * From the model's tool call to a suggestion: its changes as canvas ops,
 * then placed on the canvas. Everything the model wrote is checked against
 * what it was shown, and anything that doesn't fit (an edit to a block
 * that isn't there, a connection to a name it wasn't given, a connection
 * into something that can't read) is dropped and logged, so a bad
 * suggestion never breaks the reply.
 */

export type ReadSuggestion = { reason: string; ops: UnplacedOp[] };

const MAX_TITLE = 80;
const MAX_CONTENT = 4000;

export function readSuggestion(
  toolCalls: TypedToolCall<typeof chatTools>[],
  context: PromptContext,
): ReadSuggestion | undefined {
  const call = toolCalls.find((c) => c.toolName === PROPOSE_TOOL && !c.dynamic);
  if (!call || call.toolName !== PROPOSE_TOOL) return undefined;
  const { reason, edits = [], newNodes = [], connections = [] } = call.input;
  const byHandle = new Map(context.upstream.map((n) => [n.handle, n]));
  const ops: UnplacedOp[] = [];

  // New nodes first: connections can point at them.
  const created = new Map<string, "chat" | "document">();
  for (const node of newNodes.slice(0, MAX_NEW_NODES)) {
    const ref = node.ref.trim();
    const title = node.title.trim().slice(0, MAX_TITLE);
    if (!ref || !title || created.has(ref) || ref === "this" || byHandle.has(ref)) continue;
    created.set(ref, node.type);
    ops.push({
      op: "create",
      ref,
      type: node.type,
      title,
      content: node.type === "document" ? (node.content ?? "").trim().slice(0, MAX_CONTENT) : "",
    });
  }

  const resolve = (name: string): { ref: NodeRef; type: Doc<"nodes">["data"]["type"] } | null => {
    const key = name.trim();
    if (key === "this") return { ref: { node: context.node.nodeId }, type: context.node.type };
    const upstream = byHandle.get(key);
    if (upstream) return { ref: { node: upstream.nodeId }, type: upstream.type };
    const type = created.get(key);
    return type ? { ref: { ref: key }, type } : null;
  };
  const seen = new Set<string>();
  for (const connection of connections) {
    const from = resolve(connection.from);
    const to = resolve(connection.to);
    const key = JSON.stringify([from?.ref, to?.ref]);
    // Only a chat reads; nothing reads itself; once each.
    if (!from || !to || to.type !== "chat" || JSON.stringify(from.ref) === JSON.stringify(to.ref) || seen.has(key)) {
      console.warn("Dropped a connection the model suggested:", JSON.stringify(connection));
      continue;
    }
    seen.add(key);
    ops.push({ op: "connect", from: from.ref, to: to.ref });
  }

  const edited = new Set<string>();
  for (const edit of edits) {
    const document = byHandle.get(edit.document.trim());
    if (!document || document.type !== "document" || document.version === undefined || edited.has(document.handle)) {
      console.warn("Dropped edits to a document the model wasn't shown:", edit.document);
      continue;
    }
    if (edit.changes.length === 0) continue;
    try {
      applyEdits(document.body, edit.changes);
    } catch (err) {
      if (!(err instanceof DocumentEditError)) throw err;
      console.warn("Dropped an invalid document edit:", err.message, JSON.stringify(edit.changes));
      continue;
    }
    edited.add(document.handle);
    ops.push({ op: "editDocument", nodeId: document.nodeId, baseVersion: document.version, edits: edit.changes });
  }

  if (ops.length === 0) return undefined;
  return { reason: reason.trim().slice(0, 300), ops };
}

/** Space between a new node and its neighbours. */
const GAP = 48;

type Box = { x: number; y: number; width: number; height: number };

/**
 * Where a suggestion's new nodes go, beside the chat it came from: what
 * the chat will read (connected into it) in a column to its left, the
 * rest in a column to its right, each below the last and clear of what's
 * already on the canvas. Placed when the suggestion is saved, so the
 * preview shows exactly where accepting puts them.
 */
export async function placeOps(ctx: QueryCtx, chat: Doc<"nodes">, ops: UnplacedOp[]): Promise<CanvasOp[]> {
  const nodes = await ctx.db
    .query("nodes")
    .withIndex("by_projectId_and_deletedAt", (q) => q.eq("projectId", chat.projectId).eq("deletedAt", undefined))
    .take(2000);
  const taken: Box[] = nodes.map((n) => ({ ...n.position, ...(n.size ?? DEFAULT_SIZES[n.data.type]) }));
  const chatSize = chat.size ?? DEFAULT_SIZES[chat.data.type];
  const feedsChat = new Set(
    ops.flatMap((op) =>
      op.op === "connect" && "ref" in op.from && "node" in op.to && op.to.node === chat._id ? [op.from.ref] : [],
    ),
  );
  const next = { left: chat.position.y, right: chat.position.y };

  return ops.map((op): CanvasOp => {
    if (op.op !== "create") return op;
    const size = DEFAULT_SIZES[op.type];
    const side = feedsChat.has(op.ref) ? "left" : "right";
    const x = side === "left" ? chat.position.x - GAP * 2 - size.width : chat.position.x + chatSize.width + GAP * 2;
    let y = next[side];
    // Down past anything in the way.
    for (let tries = 0; tries < 50; tries++) {
      const box = { x, y, ...size };
      const blocking = taken.find((t) => overlaps(t, box));
      if (!blocking) break;
      y = blocking.y + blocking.height + GAP;
    }
    const placed = { x, y, ...size };
    taken.push(placed);
    next[side] = y + size.height + GAP;
    return { ...op, position: { x, y } };
  });
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;
}
