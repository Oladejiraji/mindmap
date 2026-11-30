import { v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireNode, requireProject } from "./lib/access";
import { chatTurns } from "./lib/chatTurns";
import { documentOf } from "./lib/documentRows";
import { entriesMarkdown, projectMarkdown, transcript, type ExportEntry } from "./lib/exportMarkdown";
import { userQuery } from "./lib/functions";
import { liveMembers, liveNodes } from "./lib/graph";

/*
 * Markdown exports, built here because they need every document's text
 * and every chat's messages, which the canvas doesn't load. The browser
 * copies or downloads what comes back.
 */

/** One node: a document's text, a chat's conversation, or a group with its members. */
export const node = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node } = await requireNode(ctx, args.nodeId);
    return entriesMarkdown([await entry(ctx, node, await liveMembers(ctx, node._id))]);
  },
});

/** A whole project: its nodes in canvas order, left to right then top to bottom, groups with their members. */
export const project = userQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const project = await requireProject(ctx, args.projectId);
    const nodes = (await liveNodes(ctx, project._id)).sort(canvasOrder);
    const groups = new Set(nodes.filter((n) => n.data.type === "group").map((n) => n._id));
    const entries: ExportEntry[] = [];
    for (const node of nodes) {
      if (node.groupId && groups.has(node.groupId)) continue;
      entries.push(await entry(ctx, node, nodes.filter((n) => n.groupId === node._id)));
    }
    return projectMarkdown(project.name, entries);
  },
});

function canvasOrder(a: Doc<"nodes">, b: Doc<"nodes">) {
  return a.position.x - b.position.x || a.position.y - b.position.y;
}

async function entry(ctx: QueryCtx, node: Doc<"nodes">, members: Doc<"nodes">[]): Promise<ExportEntry> {
  if (node.data.type === "group") {
    const sorted = [...members].sort(canvasOrder);
    return { title: node.title, body: "", members: await Promise.all(sorted.map((m) => entry(ctx, m, []))) };
  }
  if (node.data.type === "document") return { title: node.title, body: (await documentOf(ctx, node._id))?.content ?? "" };
  if (node.data.type === "image" || node.data.type === "pdf") {
    // The file stays where it is; the export links to it.
    const url = await ctx.storage.getUrl(node.data.storageId);
    const link = url ? (node.data.type === "image" ? `![${node.title}](${url})` : `[${node.title}](${url})`) : "";
    return { title: node.title, body: link };
  }
  return { title: node.title, body: transcript(await chatTurns(ctx, node._id)) };
}
