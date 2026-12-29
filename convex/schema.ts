import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { canvasOpValidator, suggestionStatusValidator } from "./lib/canvasOps";
import { accessNeedValidator, serviceValidator } from "./lib/connections/services";
import { editableDocValidator } from "./lib/integrations/types";
import { providerValidator } from "./lib/integrations";
import { nodeDataValidator } from "./nodeTypes";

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

/**
 * A linked doc a reply needs edit access to: which, what it's called, its
 * provider and service, and whether the reply suggested edits to it anyway
 * (dropped), rather than asking.
 */
export const editAccessNeedValidator = v.object({
  nodeId: v.id("nodes"),
  title: v.string(),
  provider: providerValidator,
  service: v.optional(serviceValidator),
  attempted: v.boolean(),
});

/** A web search a reply made: what it searched for, or that it failed. */
export const searchValidator = v.object({
  query: v.string(),
  failed: v.optional(v.boolean()),
});

/** A web page a reply's text cites, from its searches. */
export const sourceValidator = v.object({
  url: v.string(),
  title: v.optional(v.string()),
});

/** A web page a reply read: its title, if it had one, or that it couldn't be read. */
export const pageReadValidator = v.object({
  url: v.string(),
  title: v.optional(v.string()),
  failed: v.optional(v.boolean()),
});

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

  /** A canvas and everything on it. Who can open it is decided here (lib/access). */
  projects: defineTable({
    userId: v.string(),
    name: v.string(),
    /** Its name is a stand-in from the first message, until its first chat is named or you rename it. */
    autoNamed: v.optional(v.boolean()),
    updatedAt: v.number(),
    orgId: v.optional(v.id("organizations")),
    /** How many AI replies are being written in this project right now (its tab shows a spinner). */
    replying: v.optional(v.number()),
  })
    .index("by_userId_and_updatedAt", ["userId", "updatedAt"])
    .searchIndex("search_name", { searchField: "name", filterFields: ["userId"] }),

  /**
   * The projects a user has open as tabs, left to right by `order`.
   * Opening a project adds its tab; closing the tab keeps the project.
   */
  tabs: defineTable({
    userId: v.string(),
    projectId: v.id("projects"),
    order: v.number(),
    /** Pinned tabs come first and show only their icon. */
    pinned: v.optional(v.boolean()),
  })
    .index("by_userId_and_order", ["userId", "order"])
    .index("by_userId_and_projectId", ["userId", "projectId"])
    .index("by_projectId", ["projectId"]),

  /**
   * Where each person last was in a project, so coming back (from a tab,
   * Home or a link) restores it. Kept after the tab closes.
   */
  projectViews: defineTable({
    userId: v.string(),
    projectId: v.id("projects"),
    /** The node in focus, or none for the canvas. */
    focus: v.optional(v.id("nodes")),
  })
    .index("by_userId_and_projectId", ["userId", "projectId"])
    .index("by_projectId", ["projectId"]),

  /**
   * Something on the canvas: what's needed to draw and connect it, and
   * nothing more. A type's own content (a document's text, a chat's
   * messages) lives in that type's table, so editing it doesn't rerun the
   * canvas. See nodeTypes/.
   */
  nodes: defineTable({
    projectId: v.id("projects"),
    /** Who made it. Access is decided by the project. */
    userId: v.string(),
    title: v.string(),
    /** Always absolute, also for a group's members. */
    position: v.object({ x: v.number(), y: v.number() }),
    /** Missing means the type's default size. */
    size: v.optional(v.object({ width: v.number(), height: v.number() })),
    /** The group it belongs to. */
    groupId: v.optional(v.id("nodes")),
    data: nodeDataValidator,
    /** Deleted, but kept so restore and undo bring it back with its id. Removed for good later (purge). */
    deletedAt: v.optional(v.number()),
    /** Deleted because its group was, so restoring the group brings it back too. */
    deletedWithGroup: v.optional(v.boolean()),
  })
    .index("by_projectId_and_deletedAt", ["projectId", "deletedAt"])
    .index("by_groupId_and_deletedAt", ["groupId", "deletedAt"])
    .index("by_deletedAt", ["deletedAt"])
    // Which node a stored file belongs to, for sweeping files no node uses (purge.ts).
    .index("by_data_storageId", ["data.storageId"])
    .index("by_data_previewStorageId", ["data.previewStorageId"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["userId"] }),

  /** A connection: `to` reads `from`. Only types that receive can be `to` (nodeTypes/). */
  edges: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    from: v.id("nodes"),
    to: v.id("nodes"),
    deletedAt: v.optional(v.number()),
    /**
     * Deleted along with a node, at that node's `deletedAt`, so restoring
     * the node brings it back too. Not set when it was removed on its own.
     */
    deletedWithNode: v.optional(v.boolean()),
  })
    .index("by_projectId_and_deletedAt", ["projectId", "deletedAt"])
    .index("by_to_and_deletedAt", ["to", "deletedAt"])
    .index("by_from_and_deletedAt", ["from", "deletedAt"])
    .index("by_deletedAt", ["deletedAt"]),

  /** A document node's text. */
  documents: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    nodeId: v.id("nodes"),
    /** Markdown. */
    content: v.string(),
    /** Goes up by one on every save, so an AI edit made against an older version is out of date. */
    version: v.number(),
  })
    .index("by_nodeId", ["nodeId"])
    .searchIndex("search_content", { searchField: "content", filterFields: ["userId"] }),

  /**
   * A linked doc's latest copy (a Google Doc…). Read-only: only fetching
   * writes it (linkedDocs.ts). Where it's from is on its node.
   */
  linkedDocs: defineTable({
    projectId: v.id("projects"),
    /** Who added it, for search (like `documents`). Access is decided by the project. */
    userId: v.string(),
    nodeId: v.id("nodes"),
    /** Markdown. */
    content: v.string(),
    /** When it was last fetched; 0 before the first. */
    fetchedAt: v.number(),
    /** When a fetch was last tried, read or not: a doc that keeps failing isn't tried before every reply. */
    triedAt: v.optional(v.number()),
    /** Its owner asked to edit it: read through their connection from then on, public or not. */
    editing: v.optional(v.boolean()),
    /** Being edited, the last read as its owner failed (it read as public, read-only): why. */
    editProblem: v.optional(v.string()),
    /** Read through its owner's connection: the copy as the AI edits it. Gone once it's read any other way. */
    editable: v.optional(editableDocValidator),
    /** Why the last fetch failed, if it did. The copy from before stays. */
    problem: v.optional(v.string()),
    /**
     * The last fetch failed until its owner acts: connect the service, or
     * use an account that can open it. A doc added like this waits with no
     * copy, and is read once they do.
     */
    needs: v.optional(accessNeedValidator),
  })
    .index("by_nodeId", ["nodeId"])
    .index("by_userId", ["userId"])
    .searchIndex("search_content", { searchField: "content", filterFields: ["userId"] }),

  /**
   * A user's sign-in to another service (Google…), so Mindmap can read
   * their private pages there (convex/connections.ts). One per user and
   * service. Tokens are encrypted (lib/connections/crypto) and never leave
   * the server.
   */
  connections: defineTable({
    userId: v.string(),
    service: serviceValidator,
    /** Which account, to show ("you@gmail.com"). */
    account: v.string(),
    /** What the service granted. */
    scopes: v.array(v.string()),
    /** Encrypted. */
    accessToken: v.string(),
    /** Encrypted. */
    refreshToken: v.optional(v.string()),
    /** When the access token expires (ms). */
    expiresAt: v.number(),
    /** The service refused the tokens (revoked, expired): it needs connecting again. */
    broken: v.optional(v.boolean()),
  }).index("by_userId_and_service", ["userId", "service"]),

  /** A sign-in to a service in progress: one use, for a few minutes, by the user who started it. */
  connectionStarts: defineTable({
    /** The OAuth `state`: random, and how the callback finds this. */
    state: v.string(),
    userId: v.string(),
    service: serviceValidator,
    /** The PKCE verifier. */
    verifier: v.string(),
    /** The app path to go back to afterwards. */
    returnTo: v.string(),
    expiresAt: v.number(),
  }).index("by_state", ["state"]),

  /** A node's AI thread. Any node type can have one; a chat node's card is its thread. */
  chats: defineTable({
    projectId: v.id("projects"),
    nodeId: v.id("nodes"),
    isStreaming: v.optional(v.boolean()),
  }).index("by_nodeId", ["nodeId"]),

  /** Append-only: no edits or deletes once a message is finished. */
  messages: defineTable({
    projectId: v.id("projects"),
    chatId: v.id("chats"),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    index: v.number(),
    /** A user message's files, attached in the composer: nodes connected into the chat, which it reads. */
    attachments: v.optional(v.array(v.id("nodes"))),
    isStreaming: v.optional(v.boolean()),
    /** While streaming: the model has started writing a suggestion. Cleared when the reply finishes. */
    draftingSuggestion: v.optional(v.boolean()),
    /**
     * While the model writes its suggestion: what's arrived so far (the
     * reason, how many edits, the new nodes' titles), so the chat can fill
     * in the card as it comes. Cleared when the reply finishes.
     */
    draftSuggestion: v.optional(
      v.object({ reason: v.optional(v.string()), edits: v.number(), nodes: v.array(v.string()) }),
    ),
    /**
     * A reply that ended early: the model call failed, or the user stopped
     * it. The text written so far is kept. Failed replies are left out of
     * what the AI reads; stopped ones stay in.
     */
    interrupted: v.optional(v.union(v.literal("failed"), v.literal("stopped"))),
    /**
     * Linked docs the reply needs edit access to: asked for, or ones it
     * suggested edits to anyway. Shown under it as a card to allow it.
     */
    needsEditAccess: v.optional(
      v.array(editAccessNeedValidator),
    ),
    /** The web pages a reply read, in order, including ones it couldn't. */
    pages: v.optional(v.array(pageReadValidator)),
    /** The web searches a reply made, in order, including ones that failed. */
    searches: v.optional(v.array(searchValidator)),
    /** The web pages from its searches: the ones its text cites, or else the top results. */
    sources: v.optional(v.array(sourceValidator)),
    /**
     * While streaming: the web step it's on (a search, or a page it's
     * reading), for the chat to say. It stays once the step ends, until the
     * next step, the text going on, or the reply closing, so what the chat
     * says only moves forward.
     */
    activity: v.optional(
      v.object({ kind: v.union(v.literal("search"), v.literal("read")), target: v.string() }),
    ),
  }).index("by_chatId_and_index", ["chatId", "index"]),

  /**
   * What the AI suggested in a reply: changes to the canvas, as ops (see
   * lib/canvasOps). The user accepts (all or part) or rejects it.
   */
  suggestions: defineTable({
    projectId: v.id("projects"),
    /** The node whose thread the reply is in. */
    nodeId: v.id("nodes"),
    /** The assistant message that made it. */
    messageId: v.id("messages"),
    /** One line on why, shown to the user. */
    reason: v.string(),
    ops: v.array(canvasOpValidator),
    status: suggestionStatusValidator,
    /**
     * Accepted edits to linked docs (a Google Doc…) are applied after, at
     * the provider: how that went. Absent if it had none.
     */
    applied: v.optional(
      v.object({ state: v.union(v.literal("applying"), v.literal("done"), v.literal("failed")), problem: v.optional(v.string()) }),
    ),
    /** Accepted without these ops (indices into `ops`). */
    skipped: v.optional(v.array(v.number())),
  })
    .index("by_nodeId_and_status", ["nodeId", "status"])
    .index("by_projectId_and_status", ["projectId", "status"])
    .index("by_messageId", ["messageId"]),
});
