import { v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { canOpen, requireProject } from "./lib/access";
import { userQuery } from "./lib/functions";
import { snippet } from "./lib/search";

const MAX_QUERY = 200;
const MAX_NODES = 12;
const MAX_PROJECTS = 5;

/** The node types each palette kind covers: documents include linked docs; files are images and PDFs. */
const KINDS = {
  chat: ["chat"],
  document: ["document", "linkedDoc"],
  file: ["image", "pdf"],
} as const satisfies Record<string, readonly Doc<"nodes">["data"]["type"][]>;

/**
 * Finds your nodes (by title, or a document's or linked doc's text) and projects (by name)
 * as you type: the last word matches as a prefix. Title matches come
 * before document matches; with `projectId`, nodes in that project come
 * first. Search indexes filter by owner; each hit is then checked through
 * its project, and deleted ones are dropped.
 */
export const search = userQuery({
  args: {
    query: v.string(),
    /** The project you're in, ranked first. */
    projectId: v.optional(v.id("projects")),
  },
  handler: async (ctx, args) => {
    const query = args.query.trim().slice(0, MAX_QUERY);
    if (!query) return { nodes: [], projects: [] };

    const [byTitle, byContent, byLinked, projects] = await Promise.all([
      ctx.db
        .query("nodes")
        .withSearchIndex("search_title", (q) => q.search("title", query).eq("userId", ctx.userId))
        .take(MAX_NODES),
      ctx.db
        .query("documents")
        .withSearchIndex("search_content", (q) => q.search("content", query).eq("userId", ctx.userId))
        .take(MAX_NODES),
      ctx.db
        .query("linkedDocs")
        .withSearchIndex("search_content", (q) => q.search("content", query).eq("userId", ctx.userId))
        .take(MAX_NODES),
      ctx.db
        .query("projects")
        .withSearchIndex("search_name", (q) => q.search("name", query).eq("userId", ctx.userId))
        .take(MAX_PROJECTS),
    ]);

    // Title matches first, each node once, with its text when it has some.
    const hits = new Map<Id<"nodes">, { node: Doc<"nodes">; content?: string }>();
    for (const node of byTitle) hits.set(node._id, { node });
    for (const document of [...byContent, ...byLinked]) {
      const hit = hits.get(document.nodeId);
      if (hit) {
        hit.content = document.content;
        continue;
      }
      const node = await ctx.db.get(document.nodeId);
      if (node) hits.set(node._id, { node, content: document.content });
    }

    const names = new Map<Id<"projects">, string | null>();
    const projectName = async (projectId: Id<"projects">) => {
      if (!names.has(projectId)) {
        const project = await ctx.db.get(projectId);
        names.set(projectId, project && canOpen(project, ctx.userId) ? project.name : null);
      }
      return names.get(projectId) ?? null;
    };

    let found: { node: Doc<"nodes">; content?: string; project: string }[] = [];
    for (const { node, content } of hits.values()) {
      if (node.deletedAt !== undefined) continue;
      const project = await projectName(node.projectId);
      if (project !== null) found.push({ node, content: content ?? (await bodyText(ctx, node)), project });
    }
    if (args.projectId) {
      const here = args.projectId;
      found = [...found.filter((f) => f.node.projectId === here), ...found.filter((f) => f.node.projectId !== here)];
    }

    return {
      nodes: found.slice(0, MAX_NODES).map(({ node, content, project }) => ({
        _id: node._id,
        projectId: node.projectId,
        type: node.data.type,
        /** For its icon, which can depend on the node (a linked doc's provider). */
        data: node.data,
        title: node.title,
        project,
        snippet: content?.trim() ? snippet(content, query) : null,
      })),
      projects: projects.map((p) => ({ _id: p._id, name: p.name })),
    };
  },
});

const MAX_RECENT = 8;
/** How many of your projects recent nodes come from, besides the one you're in. */
const RECENT_PROJECTS = 5;
/** Nodes read per project, newest first, before keeping one type. */
const NODES_PER_PROJECT = 200;

/**
 * Your newest chats, documents or files, for the palette before you type: the
 * project you're in first, then your most recently changed projects.
 * Newest first within each project. Same shape as a search's nodes.
 */
export const recent = userQuery({
  args: {
    kind: v.union(v.literal("chat"), v.literal("document"), v.literal("file")),
    /** The project you're in, listed first. */
    projectId: v.optional(v.id("projects")),
  },
  handler: async (ctx, args) => {
    const here = args.projectId ? await requireProject(ctx, args.projectId) : null;
    const yours = await ctx.db
      .query("projects")
      .withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", ctx.userId))
      .order("desc")
      .take(RECENT_PROJECTS + 1);
    const projects = [...(here ? [here] : []), ...yours.filter((p) => p._id !== here?._id)].slice(
      0,
      RECENT_PROJECTS + (here ? 1 : 0),
    );

    const types: readonly string[] = KINDS[args.kind];
    const found: { node: Doc<"nodes">; project: string }[] = [];
    for (const project of projects) {
      if (found.length >= MAX_RECENT) break;
      const nodes = await ctx.db
        .query("nodes")
        .withIndex("by_projectId_and_deletedAt", (q) => q.eq("projectId", project._id).eq("deletedAt", undefined))
        .order("desc")
        .take(NODES_PER_PROJECT);
      for (const node of nodes) {
        if (types.includes(node.data.type)) found.push({ node, project: project.name });
      }
    }

    return found.slice(0, MAX_RECENT).map(({ node, project }) => ({
      _id: node._id,
      projectId: node.projectId,
      type: node.data.type,
      data: node.data,
      title: node.title,
      project,
      snippet: null,
    }));
  },
});

/** A document's or linked doc's text, for a title match's snippet. */
async function bodyText(ctx: QueryCtx, node: Doc<"nodes">): Promise<string | undefined> {
  const table = node.data.type === "document" ? "documents" : node.data.type === "linkedDoc" ? "linkedDocs" : null;
  if (!table) return undefined;
  const row = await ctx.db
    .query(table)
    .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
    .unique();
  return row?.content;
}
