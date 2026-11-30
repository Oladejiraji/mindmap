import { v } from "convex/values";
import type { NodeTypeDef } from "./types";

/**
 * A PDF. The file is in Convex storage; its facts fit in `data`, with an
 * image of its first page and its page count, made in the browser when
 * it's added (older PDFs have neither).
 */
export const pdfData = v.object({
  type: v.literal("pdf"),
  storageId: v.id("_storage"),
  bytes: v.number(),
  previewStorageId: v.optional(v.id("_storage")),
  pageCount: v.optional(v.number()),
});

export const pdfType: NodeTypeDef = {
  receives: false,
  create: async () => {},
  // Read as the file itself (toFile): Claude reads its text and pages.
  toContext: async () => "",
  toFile: async (ctx, node) => {
    if (node.data.type !== "pdf") return null;
    const url = await ctx.storage.getUrl(node.data.storageId);
    return url ? { url, mediaType: "application/pdf" } : null;
  },
  purge: async (ctx, node) => {
    if (node.data.type !== "pdf") return;
    await ctx.storage.delete(node.data.storageId);
    if (node.data.previewStorageId) await ctx.storage.delete(node.data.previewStorageId);
  },
};
