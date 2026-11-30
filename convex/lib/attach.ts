import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { requireNode } from "./access";
import { checkConnection } from "./graph";
import type { NodeSize } from "./nodeSizes";
import { placerBeside } from "./placement";

/*
 * Files attached in a chat's composer become nodes connected into that
 * chat, placed in a column to its left (what it reads). The functions
 * that make nodes from files (files.addFiles, nodes.importDocuments) take
 * either a position for each node (dropped on the canvas) or the chat to
 * attach them to.
 */

type Ctx = MutationCtx & { userId: string };

export type Attacher = {
  /** Where a new node goes: where it was dropped, or the next spot left of the chat. */
  position: (given: { x: number; y: number } | undefined, size: NodeSize) => { x: number; y: number };
  /** Connects a new node into the chat, if there is one. */
  connect: (nodeId: Id<"nodes">) => Promise<void>;
};

/** How to place and connect new nodes made from files: beside and into `chatId` if given. */
export async function attacher(ctx: Ctx, projectId: Id<"projects">, chatId: Id<"nodes"> | undefined): Promise<Attacher> {
  if (!chatId) {
    return {
      position: (given) => {
        if (!given) throw new ConvexError("Each file needs a position, or a chat to attach to");
        return given;
      },
      connect: async () => {},
    };
  }
  const { node: chat } = await requireNode(ctx, chatId);
  if (chat.projectId !== projectId) throw new ConvexError({ code: "NOT_FOUND", message: "Not found" });
  const place = await placerBeside(ctx, chat);
  return {
    position: (given, size) => given ?? place("left", size),
    connect: async (nodeId) => {
      await checkConnection(ctx, (await ctx.db.get(nodeId))!, chat);
      await ctx.db.insert("edges", { projectId, userId: ctx.userId, from: nodeId, to: chat._id });
    },
  };
}
