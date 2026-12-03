import type { TypedToolCall } from "ai";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { ServiceName } from "./connections/services";
import type { CanvasOp, NodeRef, UnplacedOp } from "./canvasOps";
import type { PromptContext } from "./context";
import { applyEdits, checkBlockEdits, DocumentEditError } from "./document";
import { DEFAULT_SIZES } from "./nodeSizes";
import { placerBeside } from "./placement";
import { chatTools, MAX_NEW_NODES, PROPOSE_TOOL, REQUEST_EDIT_ACCESS_TOOL } from "./tools";
import type { ProviderName } from "./integrations";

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
    const target = byHandle.get(edit.document.trim());
    // A document, or a linked doc the AI was shown as editable blocks.
    const editable = target?.type === "document" ? target.version !== undefined : !!target?.editable;
    if (!target || !editable || edited.has(target.handle)) {
      console.warn("Dropped edits to a document the model wasn't shown as editable:", edit.document);
      continue;
    }
    if (edit.changes.length === 0) continue;
    try {
      if (target.editable) checkBlockEdits(target.editable.blocks, edit.changes);
      else applyEdits(target.body, edit.changes);
    } catch (err) {
      if (!(err instanceof DocumentEditError)) throw err;
      console.warn("Dropped an invalid document edit:", err.message, JSON.stringify(edit.changes));
      continue;
    }
    edited.add(target.handle);
    ops.push(
      target.editable
        ? { op: "editLinkedDoc", nodeId: target.nodeId, revision: target.editable.revision, edits: edit.changes }
        : { op: "editDocument", nodeId: target.nodeId, baseVersion: target.version!, edits: edit.changes },
    );
  }

  if (ops.length === 0) return undefined;
  return { reason: reason.trim().slice(0, 300), ops };
}

/** A linked doc a reply needs edit access to (schema's editAccessNeedValidator). */
export type EditAccessNeed = {
  nodeId: Id<"nodes">;
  title: string;
  provider: ProviderName;
  service?: ServiceName;
  attempted: boolean;
};

/**
 * The linked docs the reply needs edit access to: ones the model asked for
 * (request_edit_access), and ones it suggested edits to that it wasn't
 * shown as editable (dropped from its suggestion). Shown under the reply
 * as a card to allow editing, rather than a suggestion quietly vanishing.
 */
export function editAccessNeeded(toolCalls: TypedToolCall<typeof chatTools>[], context: PromptContext): EditAccessNeed[] {
  const byHandle = new Map(context.upstream.map((n) => [n.handle, n]));
  const needed = new Map<string, EditAccessNeed>();
  const add = (handle: string, attempted: boolean) => {
    const target = byHandle.get(handle.trim());
    if (target?.type !== "linkedDoc" || target.editable || !target.provider || needed.has(target.nodeId)) return;
    needed.set(target.nodeId, {
      nodeId: target.nodeId,
      title: target.title,
      provider: target.provider,
      ...(target.service && { service: target.service }),
      attempted,
    });
  };
  for (const call of toolCalls) {
    if (call.dynamic) continue;
    if (call.toolName === PROPOSE_TOOL) for (const edit of call.input.edits ?? []) add(edit.document, true);
    else if (call.toolName === REQUEST_EDIT_ACCESS_TOOL) for (const handle of call.input.documents) add(handle, false);
  }
  return [...needed.values()];
}

/**
 * Where a suggestion's new nodes go, beside the chat it came from: what
 * the chat will read (connected into it) in a column to its left, the
 * rest in a column to its right (lib/placement). Placed when the
 * suggestion is saved, so the preview shows exactly where accepting puts
 * them.
 */
export async function placeOps(ctx: QueryCtx, chat: Doc<"nodes">, ops: UnplacedOp[]): Promise<CanvasOp[]> {
  const place = await placerBeside(ctx, chat);
  const feedsChat = new Set(
    ops.flatMap((op) =>
      op.op === "connect" && "ref" in op.from && "node" in op.to && op.to.node === chat._id ? [op.from.ref] : [],
    ),
  );
  return ops.map((op): CanvasOp => {
    if (op.op !== "create") return op;
    return { ...op, position: place(feedsChat.has(op.ref) ? "left" : "right", DEFAULT_SIZES[op.type]) };
  });
}
