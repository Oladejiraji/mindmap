import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { userQuery } from "./lib/functions";
import { snippet } from "./lib/search";

const MAX_QUERY = 200;
const MAX_NODES = 12;
const MAX_PROJECTS = 5;

/**
 * Finds your nodes (by title or document) and projects (by name) as you
 * type: the last word matches as a prefix. Node title matches come before
 * document matches; with `threadId`, nodes in that project come first.
 * Only ever your own: every search is filtered by owner.
 */
export const search = userQuery({
  args: {
    query: v.string(),
    /** The project you're in, ranked first. */
    threadId: v.optional(v.id("threads")),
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
        .query("nodes")
        .withSearchIndex("search_content", (q) => q.search("content", query).eq("userId", ctx.userId))
        .take(MAX_NODES),
      ctx.db
        .query("threads")
        .withSearchIndex("search_name", (q) => q.search("name", query).eq("userId", ctx.userId))
        .take(MAX_PROJECTS),
    ]);

    // Title matches first, each node once.
    const seen = new Set<Id<"nodes">>();
    let nodes: Doc<"nodes">[] = [];
    for (const node of [...byTitle, ...byContent]) {
      if (seen.has(node._id)) continue;
      seen.add(node._id);
      nodes.push(node);
    }
    if (args.threadId) {
      const here = args.threadId;
      nodes = [...nodes.filter((n) => n.threadId === here), ...nodes.filter((n) => n.threadId !== here)];
    }
    nodes = nodes.slice(0, MAX_NODES);

    // Each result says which project it's in.
    const names = new Map<Id<"threads">, string>(projects.map((p) => [p._id, p.name]));
    for (const node of nodes) {
      if (names.has(node.threadId)) continue;
      const thread = await ctx.db.get(node.threadId);
      names.set(node.threadId, thread?.name ?? "");
    }

    return {
      nodes: nodes.map((node) => ({
        _id: node._id,
        threadId: node.threadId,
        title: node.title,
        project: names.get(node.threadId) ?? "",
        snippet: node.content?.trim() ? snippet(node.content, query) : null,
      })),
      projects: projects.map((p) => ({ _id: p._id, name: p.name })),
    };
  },
});
