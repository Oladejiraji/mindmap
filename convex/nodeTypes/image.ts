import { v } from "convex/values";
import type { NodeTypeDef } from "./types";

/** An image. The file is in Convex storage; its facts fit in `data`. */
export const imageData = v.object({
  type: v.literal("image"),
  storageId: v.id("_storage"),
  mediaType: v.string(),
  bytes: v.number(),
});

export const imageType: NodeTypeDef = {
  receives: false,
  create: async () => {},
  // Read as the image itself (toFile), not as text.
  toContext: async () => "",
  toFile: async (ctx, node) => {
    if (node.data.type !== "image") return null;
    const url = await ctx.storage.getUrl(node.data.storageId);
    return url ? { url, mediaType: node.data.mediaType } : null;
  },
  purge: async (ctx, node) => {
    if (node.data.type === "image") await ctx.storage.delete(node.data.storageId);
  },
};
