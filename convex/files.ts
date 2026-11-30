import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requireNode, requireProject } from "./lib/access";
import { fileKind, fileProblem } from "./lib/files";
import { userMutation, userQuery } from "./lib/functions";
import { insertNode, positionValidator, sizeValidator } from "./lib/graph";
import { MAX_TITLE, UNTITLED } from "./lib/validation";

/*
 * Images and PDFs on the canvas. The browser uploads each file straight to
 * Convex storage (generateUploadUrl), then makes its node (addFiles), which
 * checks the stored file's type and size against lib/files. A file node's
 * card reads its file through url.
 */

/** How many files one drop can add. */
const MAX_FILES = 20;

/** A one-time URL the browser uploads a file to. */
export const generateUploadUrl = userMutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

/**
 * A node for each uploaded file, in one transaction: an image node or a
 * PDF node by the stored file's type. A file of any other type, or too
 * big, makes none of them. Returns the new nodes' ids, in order.
 */
export const addFiles = userMutation({
  args: {
    projectId: v.id("projects"),
    files: v.array(
      v.object({
        storageId: v.id("_storage"),
        title: v.string(),
        position: positionValidator,
        size: v.optional(sizeValidator),
      }),
    ),
  },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    if (args.files.length > MAX_FILES) throw new ConvexError(`You can add up to ${MAX_FILES} files at a time`);
    const nodeIds: Id<"nodes">[] = [];
    for (const file of args.files) {
      const stored = await ctx.db.system.get("_storage", file.storageId);
      if (!stored) throw new ConvexError("A file didn't finish uploading");
      const mediaType = stored.contentType ?? "";
      const problem = fileProblem(mediaType, stored.size);
      if (problem) throw new ConvexError(problem);
      const kind = fileKind(mediaType)!;
      nodeIds.push(
        await insertNode(ctx, {
          projectId: args.projectId,
          userId: ctx.userId,
          title: file.title.trim().slice(0, MAX_TITLE) || UNTITLED,
          position: file.position,
          size: file.size,
          data:
            kind === "image"
              ? { type: "image", storageId: file.storageId, mediaType, bytes: stored.size }
              : { type: "pdf", storageId: file.storageId, bytes: stored.size },
        }),
      );
    }
    if (nodeIds.length > 0) await ctx.db.patch(args.projectId, { updatedAt: Date.now() });
    return nodeIds;
  },
});

/** Where a file node's file can be loaded from; null if the node has no file. */
export const url = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node } = await requireNode(ctx, args.nodeId);
    if (node.data.type !== "image" && node.data.type !== "pdf") return null;
    return await ctx.storage.getUrl(node.data.storageId);
  },
});
