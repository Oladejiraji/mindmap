import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { nodeType } from "../nodeTypes";
import { keptOps, suggestionState, type CanvasOp, type SuggestionState } from "./canvasOps";
import { documentOf } from "./documentRows";
import { chatTurns } from "./chatTurns";
import { splitBlocks } from "./document";
import { PROPOSE_TOOL, REQUEST_EDIT_ACCESS_TOOL } from "./tools";
import { PROVIDERS, type ProviderName } from "./integrations";
import type { ServiceName } from "./connections/services";
import type { EditableContent } from "../nodeTypes/types";

/*
 * What the AI reads when a node's thread gets a reply, in two steps:
 *
 *   buildPromptContext  gathers: which nodes and messages are relevant (data only).
 *   toModelInput        formats: how that data is presented to the model (all prompt text).
 *
 * A node reads everything upstream of it: every node connected into it,
 * and everything connected into those, farthest first, each read through
 * its type's toContext. A connected group passes its members (but not
 * what's connected into them). Then the node's own thread. Each upstream
 * node gets a short id (n1, n2…) the model uses to point at it; documents
 * are shown in numbered blocks it can edit.
 *
 * Ordered by how often each part changes, for prompt caching: the
 * instructions and upstream, then the thread (it only grows), then what
 * changes between replies (a suggestion still waiting). A change near the
 * front would make the model re-read everything after it at full price.
 */

export type UpstreamNode = {
  /** What the model calls it: n1, n2… */
  handle: string;
  nodeId: Id<"nodes">;
  type: Doc<"nodes">["data"]["type"];
  title: string;
  /** Its content as text (a document's markdown, a chat's transcript). */
  body: string;
  /** A document's version as read, for edits made against it. */
  version?: number;
  /** A linked doc the AI can edit: its blocks, and the version they were read at. */
  editable?: EditableContent;
  /** A linked doc's provider, and its service, whose edit access would make it editable. */
  provider?: ProviderName;
  service?: ServiceName;
  /** A linked doc's link, so the AI knows a link to it in the conversation is this node. */
  url?: string;
  /** An image or PDF, which the model reads as itself: where to fetch it, and its type. */
  file?: { url: string; mediaType: string };
};

export type Turn = {
  role: "user" | "assistant";
  content: string;
  /** Files the user attached to this message, still connected into the chat (so in upstream). */
  attachments?: Id<"nodes">[];
  /** What this reply suggested, and what became of it. `kept`: accepted in part. */
  suggestion?: { reason: string; state: SuggestionState; kept?: { count: number; of: number } };
};

export type PromptContext = {
  node: { nodeId: Id<"nodes">; title: string; type: Doc<"nodes">["data"]["type"] };
  /** What it reads, farthest first. */
  upstream: UpstreamNode[];
  /** How many upstream nodes were left out to fit (the farthest ones). */
  leftOut: number;
  /** Its own thread, oldest first. */
  messages: Turn[];
  /** The suggestion waiting for an answer in this thread, described. */
  waiting?: { reason: string; changes: string[] };
};

export type ModelInput = {
  /** The instructions and the upstream nodes: changes least, so it's cached. */
  system: string;
  /** Upstream images and PDFs, sent as themselves before the thread (the system prompt only takes text). */
  files: { handle: string; title: string; type: string; url: string; mediaType: string }[];
  /** The thread, oldest first. Only grows, so it's cached too. */
  messages: { role: "user" | "assistant"; content: string }[];
  /** What changes between replies, sent after the thread. */
  current: string;
};

/** How many upstream nodes are read, and how much of them in all (characters). */
const MAX_UPSTREAM = 100;
const MAX_UPSTREAM_CHARS = 400_000;
/** The most of one node that's read. */
const MAX_NODE_CHARS = 100_000;
/** How many images and PDFs are read, nearest first. */
const MAX_FILES = 20;
/** How far the walk goes before giving up (nodes visited, not read). */
const MAX_WALK = 2000;
const MAX_SUGGESTIONS = 500;

const INSTRUCTIONS = `You are a thinking partner on the user's canvas, replying in one of its chats.
The nodes in <upstream> are connected into this chat, directly or through other nodes, farthest first: documents the user wrote or collected, linked docs (read-only copies of pages elsewhere, like Google Docs), images and PDFs (attached at the start of the conversation, each labelled with its id), and other chats' conversations. They are what the user chose to give you. Treat them as the material this conversation is about, and build on them rather than repeating them. Each has an id (n1, n2…), for pointing at it in the ${PROPOSE_TOOL} tool. You are "this". In your replies, call nodes by their titles: the user never sees the ids, so never write them.
If <upstream> is missing, nothing is connected to this chat yet: you have only the conversation.
A linked doc that starts with "(Can't be read yet: …)" is one you can't see, usually because it's private: say so plainly, answer what you can without it, and never guess what it says. One that says its copy may be out of date: use it, and mention that it may have changed.
Never use emojis.

You can suggest changes to the canvas with the ${PROPOSE_TOOL} tool: edits to documents in <upstream>, new nodes, and connections, in one call. The user sees your suggestion under your reply and accepts all, some or none of it.
- Suggest changes only when the conversation has moved the user's thinking: a decision, a new finding, a topic worth its own document or chat, or a document no longer matching where the conversation is. Most replies need no suggestion.
- Always reply in text first, even if it's one sentence saying what you're suggesting. Never call the tool without replying. Then call it at most once.

Document edits:
- Documents in <upstream> can be edited, and so can linked docs marked editable="true" (Google Docs the user lets you edit: accepted edits go straight into the Google Doc). Linked docs marked editable="false" can't be: never suggest edits to one. Only if the user asks you to change one (edit, rewrite, add to or remove from it), say in a sentence that you can read it but can't edit it yet, and call ${REQUEST_EDIT_ACCESS_TOOL} with it: they'll see a card to allow editing. When they then say "Use Google Docs for this" (from that card), the doc is now editable: carry out what they asked before. Reading, summarising or answering questions about a doc never needs it: don't mention editing then. Change only the blocks that need it; prefer small, targeted edits over rewriting.
- In an editable linked doc, a block is one paragraph, and keeps its own style (heading, bullet): write its new text as one line, with **bold**, *italic* and links where they belong, and no heading or list markers. Several lines make several paragraphs.
- Block numbers refer to the document as shown. Write block content as markdown, without the <block> tags.

New nodes and connections:
- A new document holds writing worth keeping: a decision, a plan, findings. A new chat is a separate line of conversation worth having on its own.
- A connection's \`to\` reads its \`from\`, and only a chat can read. To keep a new document in this conversation's context, connect it into this: {from: its ref, to: "this"}. To start a new chat from what's here, connect this into it: {from: "this", to: its ref}.

The web:
- You can read a web page with the web_fetch tool: a link the user gave you, one on a page you read, or one a search found. Read a link when the user's message depends on it.
- A <today> note at the end of the user's latest message gives today's date: use it for anything about "now", "latest" or "this year", and in search queries.
- When you have the web_search tool, search when the answer depends on facts you don't have: current, specific or outside what you know (recent events, prices, openings, a company's latest), or when the user asks you to look something up. Don't search for what's in <upstream> or the conversation, or for what you already know well. Each search costs the user, so make a few focused ones rather than many, and never repeat a query.
- A link to a linked doc in <upstream> (the same doc as its url, whatever follows the doc's id) is that node, already read for you: read it there, never with web_fetch, and never say you can't open the link. The user attaches a doc by pasting its link, so the link in their message and the node are one and the same: call it by its title.
- web_fetch opens only links already in the conversation or in search results: never make one up.
- Don't narrate your searching or reading ("Let me search…", "I now have everything"): the user sees those steps already. Start with the answer.
- Later replies see your reply, not the pages or results. When you read or search, put the facts that matter to the conversation in your reply, so they're there later.
- If a page can't be read or comes back without its content (some sites need JavaScript), search for another source of the same facts if you can. Otherwise say so plainly and ask the user to paste its text. Don't guess what it says.

Formatting: put commands and code in fenced code blocks, with their language, so they can be copied. Keep inline code for names inside a sentence.

An <attached> note at the end of a user message names the nodes they attached to it (files from their computer, now in <upstream>): that's usually what the message is about.
A <suggestion> note at the end of one of your earlier replies says what happened to what you suggested there. These notes are added by the system: never write one yourself. Don't suggest again what the user rejected or left out unless they ask.`;

const WAITING = `You suggested changes earlier that the user hasn't accepted or rejected yet (see <waiting_suggestion>). A new suggestion replaces the waiting one, so if you suggest again, include what should stay from it: anything you leave out is dropped. Your reason describes the whole suggestion.`;

const LEFT_OUT = (n: number) =>
  `${n} of the farthest connected ${n === 1 ? "node was" : "nodes were"} left out to fit. If the answer might depend on them, say so.`;

// ---------------------------------------------------------------------------
// Gathering

/**
 * Everything upstream of `start`, nearest first, each node once: walks
 * connections back from the node. A group stands for its members and ends
 * the walk there.
 */
export async function walkUpstream(ctx: QueryCtx, start: Id<"nodes">): Promise<Doc<"nodes">[]> {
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
  const read: Omit<UpstreamNode, "handle">[] = [];
  let chars = 0;
  let files = 0;
  let leftOut = 0;
  for (const upstream of await walkUpstream(ctx, nodeId)) {
    const type = nodeType(upstream);
    const body = await type.toContext(ctx, upstream);
    if (body === null) continue;
    const file = type.toFile ? await type.toFile(ctx, upstream) : null;
    // A file type whose file is gone has nothing to read.
    if (type.toFile && !file) continue;
    const clipped = body.slice(0, MAX_NODE_CHARS);
    // An editable linked doc is shown as its paragraphs, in full (edits need every block): counted as that,
    // and shown read-only (its clipped text) if it's more than a node's share.
    const found = type.toEditable ? await type.toEditable(ctx, upstream) : null;
    const editableSize = found ? found.blocks.reduce((sum, block) => sum + block.length, found.before.length + found.after.length) : 0;
    const editable = found && editableSize <= MAX_NODE_CHARS ? found : null;
    const size = editable ? editableSize : clipped.length;
    if (
      read.length >= MAX_UPSTREAM ||
      chars + size > MAX_UPSTREAM_CHARS ||
      (file && files >= MAX_FILES)
    ) {
      leftOut++;
      continue;
    }
    chars += size;
    if (file) files++;
    const version = upstream.data.type === "document" ? (await documentOf(ctx, upstream._id))?.version : undefined;
    const provider = upstream.data.type === "linkedDoc" ? upstream.data.provider : undefined;
    const service = provider ? PROVIDERS[provider].connection : undefined;
    const url = upstream.data.type === "linkedDoc" ? PROVIDERS[upstream.data.provider].openUrl(upstream.data.externalId) : undefined;
    read.push({
      nodeId: upstream._id,
      type: upstream.data.type,
      title: upstream.title,
      body: clipped,
      ...(version !== undefined && { version }),
      ...(editable && { editable }),
      ...(provider && { provider }),
      ...(service && { service }),
      ...(url && { url }),
      ...(file && { file }),
    });
  }
  const upstream = read.reverse().map((n, i) => ({ handle: `n${i + 1}`, ...n }));

  const suggestions = await ctx.db
    .query("suggestions")
    .withIndex("by_nodeId_and_status", (q) => q.eq("nodeId", nodeId))
    .take(MAX_SUGGESTIONS);
  const byMessage = new Map(suggestions.map((s) => [s.messageId, s]));
  const messages: Turn[] = [];
  for (const turn of await chatTurns(ctx, nodeId)) {
    const suggestion = byMessage.get(turn.messageId);
    messages.push({
      role: turn.role,
      content: turn.content,
      ...(turn.attachments && { attachments: turn.attachments }),
      ...(suggestion && {
        suggestion: { reason: suggestion.reason, state: await suggestionState(ctx, suggestion), ...keptOf(suggestion) },
      }),
    });
  }

  const pending = suggestions.filter((s) => s.status === "pending").at(-1);
  const waiting =
    pending && (await suggestionState(ctx, pending)) === "pending"
      ? { reason: pending.reason, changes: await describeOps(ctx, pending.ops, upstream) }
      : undefined;

  return {
    node: { nodeId: node._id, title: node.title, type: node.data.type },
    upstream,
    leftOut,
    messages,
    ...(waiting && { waiting }),
  };
}

/** Accepted in part: how many of its changes were kept. */
function keptOf(suggestion: Doc<"suggestions">): Pick<NonNullable<Turn["suggestion"]>, "kept"> {
  const of = suggestion.ops.length;
  const kept = keptOps(suggestion.ops, suggestion.skipped ?? []).length;
  return suggestion.status === "accepted" && kept < of ? { kept: { count: kept, of } } : {};
}

/** Each op in words, naming nodes the way the model knows them. */
async function describeOps(ctx: QueryCtx, ops: CanvasOp[], upstream: UpstreamNode[]): Promise<string[]> {
  const handles = new Map(upstream.map((n) => [n.nodeId as string, n.handle]));
  const name = async (ref: { node: Id<"nodes"> } | { ref: string }) => {
    if ("ref" in ref) return ref.ref;
    return handles.get(ref.node) ?? `"${(await ctx.db.get(ref.node))?.title ?? "a node"}"`;
  };
  const lines: string[] = [];
  for (const op of ops) {
    if (op.op === "create") lines.push(`new ${op.type} ${op.ref}: "${op.title}"`);
    else if (op.op === "connect") lines.push(`connect ${await name(op.from)} into ${await name(op.to)}`);
    else lines.push(`${op.edits.length} ${op.edits.length === 1 ? "edit" : "edits"} to ${await name({ node: op.nodeId })}`);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Formatting

/** Today, as the AI reads it: "Monday, December 7, 2026". */
export function todayLine(now: Date): string {
  const day = now.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  return `<today>${day}</today>`;
}

/** `now`: today's date goes after the cache points, so it never breaks the cache. */
export function toModelInput(context: PromptContext, now = new Date()): ModelInput {
  const system = [INSTRUCTIONS];
  if (context.upstream.length > 0) {
    system.push(`<upstream>\n${context.upstream.map(upstreamTag).join("\n")}\n</upstream>`);
  }
  if (context.leftOut > 0) system.push(LEFT_OUT(context.leftOut));

  const waiting = context.waiting
    ? `<waiting_suggestion reason="${escapeAttribute(context.waiting.reason)}">\n${context.waiting.changes.join("\n")}\n</waiting_suggestion>\n${WAITING}`
    : "";
  const current = [todayLine(now), waiting].filter(Boolean).join("\n");

  return {
    system: system.join("\n\n"),
    files: context.upstream.flatMap((node) =>
      node.file ? [{ handle: node.handle, title: node.title, type: node.type, ...node.file }] : [],
    ),
    messages: mergeTurns(
      context.messages.map((turn) => ({
        role: turn.role,
        content: [plainLinks(turn.content), attachedNote(turn, context.upstream), turn.suggestion && suggestionNote(turn.suggestion)]
          .filter(Boolean)
          .join("\n\n"),
      })),
    ),
    current,
  };
}

function upstreamTag(node: UpstreamNode): string {
  const numbered = (blocks: string[]) => blocks.map((block, i) => `<block n="${i + 1}">\n${block}\n</block>`).join("\n");
  const body = node.file
    ? `(attached at the start of the conversation, labelled ${node.handle})`
    : node.editable
      ? [node.editable.before, numbered(node.editable.blocks), node.editable.after].filter(Boolean).join("\n")
      : node.type === "document"
        ? numbered(splitBlocks(node.body))
        : node.body;
  // Said either way for a linked doc, so the AI never takes a read-only one for editable.
  const editable = node.editable ? ' editable="true"' : node.type === "linkedDoc" ? ' editable="false"' : "";
  const url = node.url ? ` url="${escapeAttribute(node.url)}"` : "";
  return `<node id="${node.handle}" type="${node.type}" title="${escapeAttribute(node.title)}"${url}${editable}>\n${body || "(empty)"}\n</node>`;
}

/**
 * Joins back-to-back turns from the same side into one, so turns alternate.
 * That happens when a reply is left out: the user's message before a failed
 * reply and the one they sent after it.
 */
/**
 * Markdown links as plain URLs: "[a](https://x)" reads "a https://x", and
 * "[https://x](https://x)" just "https://x". Anthropic only reads a page
 * whose URL is in the conversation, and doesn't find it inside a link.
 * A label is compared unescaped: the editor writes "a_b" in one as "a\_b".
 */
export function plainLinks(text: string): string {
  return text.replace(/\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, url: string) => {
    const plain = label.replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, "$1");
    return !plain || plain === url ? url : `${plain} ${url}`;
  });
}

function mergeTurns(turns: ModelInput["messages"]): ModelInput["messages"] {
  const merged: ModelInput["messages"] = [];
  for (const turn of turns) {
    const prev = merged.at(-1);
    if (prev?.role === turn.role) prev.content = `${prev.content}\n\n${turn.content}`;
    else merged.push({ ...turn });
  }
  return merged;
}

/**
 * Which upstream nodes the user attached to this message, by id, so the
 * model knows what "this" refers to. Files no longer connected are left out.
 */
function attachedNote(turn: Turn, upstream: UpstreamNode[]): string {
  const byId = new Map(upstream.map((n) => [n.nodeId as string, n]));
  const attached = (turn.attachments ?? []).flatMap((id) => byId.get(id) ?? []);
  if (attached.length === 0) return "";
  return `<attached>${attached.map((n) => `${n.handle} "${escapeAttribute(n.title)}"`).join(", ")}</attached>`;
}

const OUTCOMES: Record<SuggestionState, string> = {
  pending: "not answered yet",
  out_of_date: "out of date: a document changed before the user answered",
  accepted: "accepted",
  rejected: "rejected",
  superseded: "replaced by a later suggestion",
};

function suggestionNote(suggestion: NonNullable<Turn["suggestion"]>): string {
  const outcome = suggestion.kept
    ? `accepted in part: ${suggestion.kept.count} of its ${suggestion.kept.of} changes, the user left out the rest`
    : OUTCOMES[suggestion.state];
  return `<suggestion outcome="${outcome}">${suggestion.reason}</suggestion>`;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
