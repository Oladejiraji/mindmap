import { ConvexError, v } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireNode, requireProject } from "./lib/access";
import { fileKind, fileProblem, MAX_PREVIEW_BYTES, PREVIEW_TYPES } from "./lib/files";
import { userMutation, userQuery } from "./lib/functions";
import { insertNode, positionValidator, sizeValidator } from "./lib/graph";
import { MAX_TITLE, UNTITLED } from "./lib/validation";

/*
 * Images and PDFs on the canvas. The browser uploads each file straight to
 * Convex storage (generateUploadUrl), with a PDF's page-one preview, then
 * makes their nodes (addFiles), which checks each stored file's type and
 * size against lib/files. A file node's card reads its file through url,
 * a PDF's preview through previewUrl. Files no node uses are swept daily
 * (purge.orphanFiles).
 */

/** How many files one drop can add. */
const MAX_FILES = 20;

/** A one-time URL the browser uploads a file to. It expires after an hour. */
export const generateUploadUrl = userMutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

/**
 * A node for each uploaded file, in one go: an image node or a PDF node
 * by the stored file's type. If any file can't be added (another type,
 * too big, a bad preview), none are, and every file in the batch is
 * deleted; it returns why rather than throwing, since a throw would undo
 * the deletes too.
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
        /** A PDF's first page, as an image. */
        previewStorageId: v.optional(v.id("_storage")),
        pageCount: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, args): Promise<{ nodeIds: Id<"nodes">[] } | { error: string }> => {
    await requireProject(ctx, args.projectId);
    if (args.files.length > MAX_FILES) throw new ConvexError(`You can add up to ${MAX_FILES} files at a time`);

    // Every file is checked before any node is made.
    const checked: { mediaType: string; bytes: number }[] = [];
    for (const file of args.files) {
      const problem = await checkFile(ctx, file);
      if (typeof problem === "string") {
        await discard(ctx, args.files);
        return { error: `${file.title}: ${problem}` };
      }
      checked.push(problem);
    }

    const nodeIds: Id<"nodes">[] = [];
    for (const [i, file] of args.files.entries()) {
      const { mediaType, bytes } = checked[i];
      nodeIds.push(
        await insertNode(ctx, {
          projectId: args.projectId,
          userId: ctx.userId,
          title: file.title.trim().slice(0, MAX_TITLE) || UNTITLED,
          position: file.position,
          size: file.size,
          data:
            fileKind(mediaType) === "image"
              ? { type: "image", storageId: file.storageId, mediaType, bytes }
              : {
                  type: "pdf",
                  storageId: file.storageId,
                  bytes,
                  ...(file.previewStorageId && { previewStorageId: file.previewStorageId }),
                  ...(file.pageCount !== undefined && { pageCount: Math.max(1, Math.round(file.pageCount)) }),
                },
        }),
      );
    }
    if (nodeIds.length > 0) await ctx.db.patch(args.projectId, { updatedAt: Date.now() });
    return { nodeIds };
  },
});

type UploadedFile = { storageId: Id<"_storage">; previewStorageId?: Id<"_storage"> };

/** A stored file's type and size if it can become a node, or why it can't. */
async function checkFile(
  ctx: MutationCtx,
  file: UploadedFile,
): Promise<{ mediaType: string; bytes: number } | string> {
  const stored = await ctx.db.system.get("_storage", file.storageId);
  if (!stored) return "it didn't finish uploading";
  const mediaType = stored.contentType ?? "";
  const problem = fileProblem(mediaType, stored.size);
  if (problem) return problem;
  if (file.previewStorageId) {
    if (fileKind(mediaType) !== "pdf") return "only a PDF has a preview";
    const preview = await ctx.db.system.get("_storage", file.previewStorageId);
    if (!preview) return "its preview didn't finish uploading";
    if (!(PREVIEW_TYPES as readonly string[]).includes(preview.contentType ?? "")) return "its preview isn't an image";
    if (preview.size > MAX_PREVIEW_BYTES) return "its preview is too big";
  }
  return { mediaType, bytes: stored.size };
}

/** Deletes every file in a batch that can't be added, so none are left unused. */
async function discard(ctx: MutationCtx, files: UploadedFile[]) {
  for (const file of files) {
    for (const id of [file.storageId, file.previewStorageId]) {
      if (id && (await ctx.db.system.get("_storage", id))) await ctx.storage.delete(id);
    }
  }
}

/** Where a file node's file can be loaded from; null if the node has no file. */
export const url = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node } = await requireNode(ctx, args.nodeId);
    if (node.data.type !== "image" && node.data.type !== "pdf") return null;
    return await ctx.storage.getUrl(node.data.storageId);
  },
});

/** Where a PDF's page-one preview can be loaded from; null if it has none. */
export const previewUrl = userQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const { node } = await requireNode(ctx, args.nodeId);
    if (node.data.type !== "pdf" || !node.data.previewStorageId) return null;
    return await ctx.storage.getUrl(node.data.previewStorageId);
  },
});
