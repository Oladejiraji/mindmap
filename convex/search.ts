import { v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { canOpen } from "./lib/access";
import { userQuery } from "./lib/functions";
import { snippet } from "./lib/search";

const MAX_QUERY = 200;
const MAX_NODES = 12;
const MAX_PROJECTS = 5;

/**
 * Finds your nodes (by title, or a document's text) and projects (by name)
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

    const [byTitle, byContent, projects] = await Promise.all([
      ctx.db
        .query("nodes")
        .withSearchIndex("search_title", (q) => q.search("title", query).eq("userId", ctx.userId))
        .take(MAX_NODES),
      ctx.db
        .query("documents")
        .withSearchIndex("search_content", (q) => q.search("content", query).eq("userId", ctx.userId))
        .take(MAX_NODES),
      ctx.db
        .query("projects")
        .withSearchIndex("search_name", (q) => q.search("name", query).eq("userId", ctx.userId))
        .take(MAX_PROJECTS),
    ]);

    // Title matches first, each node once, with its document's text when it has one.
    const hits = new Map<Id<"nodes">, { node: Doc<"nodes">; content?: string }>();
    for (const node of byTitle) hits.set(node._id, { node });
    for (const document of byContent) {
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
      if (project !== null) found.push({ node, content: content ?? (await documentText(ctx, node)), project });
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
        title: node.title,
        project,
        snippet: content?.trim() ? snippet(content, query) : null,
      })),
      projects: projects.map((p) => ({ _id: p._id, name: p.name })),
    };
  },
});

/** A document node's text, for a title match's snippet. */
async function documentText(ctx: QueryCtx, node: Doc<"nodes">): Promise<string | undefined> {
  if (node.data.type !== "document") return undefined;
  const document = await ctx.db
    .query("documents")
    .withIndex("by_nodeId", (q) => q.eq("nodeId", node._id))
    .unique();
  return document?.content;
}
