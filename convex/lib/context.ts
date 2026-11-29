import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { nodeType } from "../nodeTypes";
import { chatTurns, type ChatTurn } from "./chatTurns";

/*
 * What the AI reads when a node's thread gets a reply, in two steps:
 *
 *   buildPromptContext  gathers: which nodes and messages are relevant (data only).
 *   toModelInput        formats: how that data is presented to the model (all prompt text).
 *
 * A node reads everything upstream of it: every node connected into it,
 * and everything connected into those, farthest first, each read through
 * its type's toContext. A connected group passes its members (but not
 * what's connected into them). Then the node's own thread.
 *
 * Ordered by how often each part changes, for prompt caching: the
 * instructions and upstream, then the thread (it only grows), then what
 * changes between replies (`current`, empty until replies can suggest
 * canvas changes). A change near the front would make the model re-read
 * everything after it at full price.
 */

export type UpstreamNode = {
  nodeId: Id<"nodes">;
  type: Doc<"nodes">["data"]["type"];
  title: string;
  /** Its content as text (a document's markdown, a chat's transcript). */
  body: string;
};

export type PromptContext = {
  node: { nodeId: Id<"nodes">; title: string };
  /** What it reads, farthest first. */
  upstream: UpstreamNode[];
  /** How many upstream nodes were left out to fit (the farthest ones). */
  leftOut: number;
  /** Its own thread, oldest first. */
  messages: ChatTurn[];
};

export type ModelInput = {
  /** The instructions and the upstream nodes: changes least, so it's cached. */
  system: string;
  /** The thread, oldest first. Only grows, so it's cached too. */
  messages: ChatTurn[];
  /** What changes between replies, sent after the thread. Empty for now. */
  current: string;
};

/** How many upstream nodes are read, and how much of them in all (characters). */
const MAX_UPSTREAM = 100;
const MAX_UPSTREAM_CHARS = 400_000;
/** The most of one node that's read. */
const MAX_NODE_CHARS = 100_000;
/** How far the walk goes before giving up (nodes visited, not read). */
const MAX_WALK = 2000;

const INSTRUCTIONS = `You are a thinking partner on the user's canvas, replying in one of its chats.
The nodes in <upstream> are connected into this chat, directly or through other nodes, farthest first: documents the user wrote or collected, and other chats' conversations. They are what the user chose to give you. Treat them as the material this conversation is about, and build on them rather than repeating them.
If <upstream> is missing, nothing is connected to this chat yet: you have only the conversation.
Never use emojis.`;

const LEFT_OUT = (n: number) =>
  `${n} of the farthest connected ${n === 1 ? "node was" : "nodes were"} left out to fit. If the answer might depend on them, say so.`;

// ---------------------------------------------------------------------------
// Gathering

/**
 * Everything upstream of `start`, nearest first, each node once: walks
 * connections back from the node. A group stands for its members and ends
 * the walk there.
 */
async function walkUpstream(ctx: QueryCtx, start: Id<"nodes">): Promise<Doc<"nodes">[]> {
  const seen = new Set<Id<"nodes">>([start]);
  const found: Doc<"nodes">[] = [];
  let frontier: Id<"nodes">[] = [start];
  while (frontier.length > 0 && seen.size < MAX_WALK) {
    const next: Id<"nodes">[] = [];
    for (const id of frontier) {
      const edges = await ctx.db
        .query("edges")
        .withIndex("by_to_and_deletedAt", (q) => q.eq("to", id).eq("deletedAt", undefined))
        .take(MAX_UPSTREAM);
      for (const edge of edges) {
        if (seen.has(edge.from)) continue;
        seen.add(edge.from);
        const node = await ctx.db.get(edge.from);
        if (!node || node.deletedAt !== undefined) continue;
        if (node.data.type === "group") {
          const members = await ctx.db
            .query("nodes")
            .withIndex("by_groupId_and_deletedAt", (q) => q.eq("groupId", node._id).eq("deletedAt", undefined))
            .take(MAX_UPSTREAM);
          for (const member of members) {
            if (seen.has(member._id)) continue;
            seen.add(member._id);
            found.push(member);
          }
          continue;
        }
        found.push(node);
        next.push(node._id);
      }
    }
    frontier = next;
  }
  return found;
}

export async function buildPromptContext(ctx: QueryCtx, nodeId: Id<"nodes">): Promise<PromptContext | null> {
  const node = await ctx.db.get(nodeId);
  if (!node || node.deletedAt !== undefined) return null;

  // Nearest first: when it doesn't all fit, the farthest go.
  const read: UpstreamNode[] = [];
  let chars = 0;
  let leftOut = 0;
  for (const upstream of await walkUpstream(ctx, nodeId)) {
    const body = await nodeType(upstream).toContext(ctx, upstream);
    if (body === null) continue;
    const clipped = body.slice(0, MAX_NODE_CHARS);
    if (read.length >= MAX_UPSTREAM || chars + clipped.length > MAX_UPSTREAM_CHARS) {
      leftOut++;
      continue;
    }
    chars += clipped.length;
    read.push({ nodeId: upstream._id, type: upstream.data.type, title: upstream.title, body: clipped });
  }

  return {
    node: { nodeId: node._id, title: node.title },
    upstream: read.reverse(),
    leftOut,
    messages: await chatTurns(ctx, node._id),
  };
}

// ---------------------------------------------------------------------------
// Formatting

export function toModelInput(context: PromptContext): ModelInput {
  const system = [INSTRUCTIONS];
  if (context.upstream.length > 0) {
    const nodes = context.upstream.map(
      (n) => `<node type="${n.type}" title="${escapeAttribute(n.title)}">\n${n.body || "(empty)"}\n</node>`,
    );
    system.push(`<upstream>\n${nodes.join("\n")}\n</upstream>`);
  }
  if (context.leftOut > 0) system.push(LEFT_OUT(context.leftOut));
  return { system: system.join("\n\n"), messages: mergeTurns(context.messages), current: "" };
}

/**
 * Joins back-to-back turns from the same side into one, so turns alternate.
 * That happens when a reply is left out: the user's message before a failed
 * reply and the one they sent after it.
 */
function mergeTurns(turns: ChatTurn[]): ChatTurn[] {
  const merged: ChatTurn[] = [];
  for (const turn of turns) {
    const prev = merged.at(-1);
    if (prev?.role === turn.role) prev.content = `${prev.content}\n\n${turn.content}`;
    else merged.push({ ...turn });
  }
  return merged;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
