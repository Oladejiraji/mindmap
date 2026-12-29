import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { findNode } from "./lib/access";
import { unplacedOpValidator } from "./lib/canvasOps";
import { placeOps } from "./lib/suggestions";
import { userQuery } from "./lib/functions";
import { countReply } from "./lib/replying";
import { MAX_PAGE_READS, MAX_SEARCHES } from "./lib/models";
import { editAccessNeedValidator, pageReadValidator, searchValidator, sourceValidator } from "./schema";

/** A reply's pages are kept to what it can read, with room for retries. */
const MAX_PAGES = MAX_PAGE_READS * 2;

/*
 * Messages are written by chat.ts (send, retry, stop) and by the reply
 * job (internal.chat.respond) through the internal mutations below. The
 * browser has no direct way to write one. Append-only: a finished message
 * is never edited or deleted.
 *
 * A reply's life: chat.send inserts it empty with isStreaming, the job
 * patches its text as it streams, and it's closed exactly once, by
 * whichever comes first:
 *   - the job finishing (finishStreamingMessage), possibly as failed
 *   - the user stopping it (chat.stop)
 *   - the timeout (expireReply), if the job died without closing it
 * Once closed, later writes from the job are ignored: the patch mutations
 * tell it the reply is closed, so it stops streaming.
 */

const MAX_MESSAGES = 500;

/** The node's thread, oldest first. Empty if it has none. */
export const listByNode = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    if (!(await findNode(ctx, args.nodeId))) return [];
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_nodeId", (q) => q.eq("nodeId", args.nodeId))
      .unique();
    if (!chat) return [];
    return await ctx.db
      .query("messages")
      .withIndex("by_chatId_and_index", (q) => q.eq("chatId", chat._id))
      .take(MAX_MESSAGES);
  },
});

/** Saves the reply text so far. `closed` means the reply was stopped or timed out: stop streaming. */
export const patchStreamingContent = internalMutation({
  args: { messageId: v.id("messages"), content: v.string() },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    // The text going on: whatever web step it was on is over.
    await ctx.db.patch(args.messageId, { content: args.content, activity: undefined });
    return { closed: false };
  },
});

/**
 * Marks a streaming reply as writing a suggestion, so the chat can show a
 * placeholder until it arrives. Also saves the reply text so far: the
 * text is done once the model moves on to the suggestion.
 */
export const startDraftingSuggestion = internalMutation({
  args: { messageId: v.id("messages"), content: v.string() },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    await ctx.db.patch(args.messageId, { content: args.content, draftingSuggestion: true, activity: undefined });
    return { closed: false };
  },
});

/**
 * The reply started reading a web page: saves the text so far (it's
 * paused while it reads) and which page, so the chat can say so.
 */
export const startReading = internalMutation({
  args: { messageId: v.id("messages"), content: v.string(), url: v.string() },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    await ctx.db.patch(args.messageId, { content: args.content, activity: { kind: "read", target: args.url } });
    return { closed: false };
  },
});

/**
 * A page read ended: adds it to the reply's pages, read or not. A page
 * read again (the model sometimes does) is listed once, as the latest read.
 * Without a page, the read isn't listed (one the model shouldn't have tried).
 */
export const finishReading = internalMutation({
  args: { messageId: v.id("messages"), page: v.optional(pageReadValidator) },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    const { page } = args;
    const others = (message.pages ?? []).filter((read) => read.url !== page?.url);
    await ctx.db.patch(args.messageId, {
      pages: page ? [...others, page].slice(0, MAX_PAGES) : message.pages,
    });
    return { closed: false };
  },
});

/**
 * The reply started a web search: saves the text so far (it's paused while
 * it searches) and what for, so the chat can say so.
 */
export const startSearching = internalMutation({
  args: { messageId: v.id("messages"), content: v.string(), query: v.string() },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    await ctx.db.patch(args.messageId, { content: args.content, activity: { kind: "search", target: args.query } });
    return { closed: false };
  },
});

/** A web search ended: adds it to the reply's searches, found or not. */
export const finishSearching = internalMutation({
  args: { messageId: v.id("messages"), search: searchValidator },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    await ctx.db.patch(args.messageId, {
      searches: [...(message.searches ?? []), args.search].slice(0, MAX_SEARCHES * 2),
    });
    return { closed: false };
  },
});

/** Saves what's arrived of the suggestion being written, so the chat can fill in its card as it comes. */
export const patchDraftSuggestion = internalMutation({
  args: {
    messageId: v.id("messages"),
    draft: v.object({ reason: v.optional(v.string()), edits: v.number(), nodes: v.array(v.string()) }),
  },
  handler: async (ctx, args): Promise<{ closed: boolean }> => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return { closed: true };
    await ctx.db.patch(args.messageId, { draftSuggestion: args.draft });
    return { closed: false };
  },
});

/**
 * Closes a reply with its final text and what it suggested, if anything:
 * placed on the canvas here, so the preview is where accepting puts it. A
 * new suggestion replaces any unanswered one in the same thread: only one
 * can apply cleanly, and the newest reflects the conversation.
 * Does nothing if the reply was already closed (stopped or timed out).
 */
export const finishStreamingMessage = internalMutation({
  args: {
    messageId: v.id("messages"),
    content: v.string(),
    /** The model call failed. The text so far is kept. */
    failed: v.optional(v.boolean()),
    suggestion: v.optional(v.object({ reason: v.string(), ops: v.array(unplacedOpValidator) })),
    /** Linked docs it needs edit access to (asked for, or edits to them dropped). */
    needsEditAccess: v.optional(
      v.array(editAccessNeedValidator),
    ),
    /** The web pages its text cites. */
    sources: v.optional(v.array(sourceValidator)),
  },
  handler: async (ctx, args) => {
    const message = await getMessage(ctx, args.messageId);
    if (!message.isStreaming) return null;
    await closeReply(ctx, message, {
      content: args.content,
      ...(args.failed && { interrupted: "failed" as const }),
      ...(args.needsEditAccess && { needsEditAccess: args.needsEditAccess }),
      ...(args.sources && { sources: args.sources }),
    });
    const chat = await ctx.db.get(message.chatId);
    const node = chat && (await ctx.db.get(chat.nodeId));
    // Asked to edit: the chat owner's docs switch to being read as them, so they're editable next time.
    if (args.needsEditAccess?.length && node) {
      await ctx.runMutation(internal.linkedDocs.markEditing, {
        nodeIds: args.needsEditAccess.map((doc) => doc.nodeId),
        owner: node.userId,
      });
    }
    if (!args.suggestion || args.failed || !node) return null;
    const pending = await ctx.db
      .query("suggestions")
      .withIndex("by_nodeId_and_status", (q) => q.eq("nodeId", node._id).eq("status", "pending"))
      .take(100);
    for (const older of pending) await ctx.db.patch(older._id, { status: "superseded" });
    await ctx.db.insert("suggestions", {
      projectId: node.projectId,
      nodeId: node._id,
      messageId: message._id,
      reason: args.suggestion.reason,
      ops: await placeOps(ctx, node, args.suggestion.ops),
      status: "pending",
    });
    return null;
  },
});

/**
 * Scheduled when a reply starts, for longer than the reply job can run.
 * If the reply is still open by then, the job died without closing it:
 * mark it failed so the chat isn't stuck waiting on it.
 */
export const expireReply = internalMutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId);
    if (!message?.isStreaming) return null;
    await closeReply(ctx, message, { interrupted: "failed" });
    return null;
  },
});

/** Ends a streaming reply and frees its chat for the next message. */
export async function closeReply(
  ctx: MutationCtx,
  message: Doc<"messages">,
  fields: Partial<Pick<Doc<"messages">, "content" | "interrupted" | "needsEditAccess" | "sources">>,
) {
  await ctx.db.patch(message._id, {
    ...fields,
    isStreaming: false,
    draftingSuggestion: undefined,
    draftSuggestion: undefined,
    activity: undefined,
  });
  const chat = await ctx.db.get(message.chatId);
  if (!chat) throw new ConvexError("Chat not found");
  await ctx.db.patch(chat._id, { isStreaming: false });
  await countReply(ctx, message.projectId, -1);
}

async function getMessage(ctx: MutationCtx, messageId: Doc<"messages">["_id"]) {
  const message = await ctx.db.get(messageId);
  if (!message) throw new ConvexError("Message not found");
  return message;
}
