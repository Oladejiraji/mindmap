import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { documentEditValidator } from "./lib/document";
import { proposedBranchValidator } from "./lib/proposals";

export const proposalStatusValidator = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("rejected"),
  /** A newer suggestion for the same node replaced it before it was answered. */
  v.literal("superseded"),
);

export const teamSizeValidator = v.union(
  v.literal("1-10"),
  v.literal("11-50"),
  v.literal("51-200"),
  v.literal("200+"),
);

export const jobRoleValidator = v.union(
  v.literal("product"),
  v.literal("design"),
  v.literal("engineering"),
  v.literal("research"),
  v.literal("leadership"),
  v.literal("other"),
);

export const useCaseValidator = v.union(
  v.literal("research"),
  v.literal("strategy"),
  v.literal("product-discovery"),
  v.literal("learning"),
  v.literal("planning"),
  v.literal("other"),
);

export const orgRoleValidator = v.union(
  v.literal("owner"),
  v.literal("admin"),
  v.literal("member"),
);

export const invitationStatusValidator = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("declined"),
);

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    onboardedAt: v.optional(v.number()),
    jobRole: v.optional(jobRoleValidator),
  }).index("by_tokenIdentifier", ["tokenIdentifier"]),

  organizations: defineTable({
    name: v.string(),
    teamSize: v.optional(teamSizeValidator),
    useCases: v.array(useCaseValidator),
    createdBy: v.string(),
  }).index("by_createdBy", ["createdBy"]),

  memberships: defineTable({
    userId: v.string(),
    orgId: v.id("organizations"),
    role: orgRoleValidator,
  })
    .index("by_userId", ["userId"])
    .index("by_orgId", ["orgId"])
    .index("by_userId_orgId", ["userId", "orgId"]),

  invitations: defineTable({
    email: v.string(),
    orgId: v.id("organizations"),
    invitedBy: v.string(),
    role: orgRoleValidator,
    status: invitationStatusValidator,
    expiresAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_orgId", ["orgId"])
    .index("by_email_orgId", ["email", "orgId"]),

  threads: defineTable({
    userId: v.string(),
    name: v.string(),
    updatedAt: v.optional(v.number()),
    orgId: v.optional(v.id("organizations")),
    /** How many AI replies are being written in this project right now (its tab shows a spinner). */
    replying: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .searchIndex("search_name", { searchField: "name", filterFields: ["userId"] }),

  /**
   * The projects a user has open as tabs, left to right by `order`.
   * Opening a project adds its tab; closing the tab keeps the project.
   */
  tabs: defineTable({
    userId: v.string(),
    threadId: v.id("threads"),
    order: v.number(),
    /** Pinned tabs come first and show only their icon. */
    pinned: v.optional(v.boolean()),
  })
    .index("by_userId_and_order", ["userId", "order"])
    .index("by_userId_and_threadId", ["userId", "threadId"])
    .index("by_threadId", ["threadId"]),

  /**
   * Where each person last was in a project, so coming back (from a tab,
   * Home or a link) restores it. Kept after the tab closes.
   */
  projectViews: defineTable({
    userId: v.string(),
    threadId: v.id("threads"),
    /** The project URL's query: "view=chat&node=…", "panel=…&tab=chat", or "" for the canvas. */
    search: v.string(),
  })
    .index("by_userId_and_threadId", ["userId", "threadId"])
    .index("by_threadId", ["threadId"]),

  nodes: defineTable({
    userId: v.string(),
    threadId: v.id("threads"),
    parentId: v.union(v.id("nodes"), v.null()),
    title: v.string(),
    /** The node's document, as markdown. */
    content: v.optional(v.string()),
    /** Goes up by one on every content save. Missing means 0. */
    contentVersion: v.optional(v.number()),
    summary: v.optional(v.string()),
    position: v.optional(
      v.object({
        x: v.number(),
        y: v.number(),
      }),
    ),
  })
    .index("by_threadId", ["threadId"])
    .index("by_parentId", ["parentId"])
    .index("by_userId_and_threadId", ["userId", "threadId"])
    // For search: one searched field per index, so titles and documents each get one.
    .searchIndex("search_title", { searchField: "title", filterFields: ["userId"] })
    .searchIndex("search_content", { searchField: "content", filterFields: ["userId"] }),

  chats: defineTable({
    nodeId: v.id("nodes"),
    isStreaming: v.optional(v.boolean()),
  }).index("by_nodeId", ["nodeId"]),

  messages: defineTable({
    chatId: v.id("chats"),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    index: v.number(),
    isStreaming: v.optional(v.boolean()),
    /** While streaming: the model has started writing a document edit. Cleared when the reply finishes. */
    draftingEdit: v.optional(v.boolean()),
    /**
     * While the model writes its suggestion: what's arrived so far (the
     * reason, how many edits, the branch titles), so the chat can fill in
     * the card as it comes. Cleared when the reply finishes.
     */
    draftSuggestion: v.optional(
      v.object({ reason: v.optional(v.string()), edits: v.number(), branches: v.array(v.string()) }),
    ),
    /**
     * A reply that ended early: the model call failed, or the user stopped
     * it. The text written so far is kept. Failed replies are left out of
     * what the AI reads; stopped ones stay in.
     */
    interrupted: v.optional(v.union(v.literal("failed"), v.literal("stopped"))),
  }).index("by_chatId_and_index", ["chatId", "index"]),

  /**
   * What the AI suggested in a reply in a node's chat: edits to the node's
   * document, new branches under it, or both (see lib/proposals). The user
   * accepts (all or part) or rejects it. Document edits only apply to the
   * version they were made against: if it changed since, it's out of date.
   */
  proposals: defineTable({
    nodeId: v.id("nodes"),
    /** The assistant message that made the suggestion. */
    messageId: v.id("messages"),
    /** The node's contentVersion when the AI read the document. */
    baseVersion: v.number(),
    /** One line on why, shown to the user. */
    reason: v.string(),
    /** Edits to the document. Empty when it only adds branches. */
    edits: v.array(documentEditValidator),
    /** New children of the node, each with a starting document. */
    branches: v.optional(v.array(proposedBranchValidator)),
    status: proposalStatusValidator,
    /** Accepted without these edits (indices into `edits`). */
    skipped: v.optional(v.array(v.number())),
    /** Accepted without these branches (indices into `branches`). */
    skippedBranches: v.optional(v.array(v.number())),
  })
    .index("by_nodeId_and_status", ["nodeId", "status"])
    .index("by_messageId", ["messageId"]),
});
