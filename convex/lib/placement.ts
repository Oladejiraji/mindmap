import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { DEFAULT_SIZES, type NodeSize } from "./nodeSizes";

/*
 * Where new nodes go beside a node: in a column to its left (what it
 * reads) or its right (what comes out of it), each below the last and
 * clear of what's already on the canvas. Used for a suggestion's new
 * nodes and for files attached in a chat's composer.
 */

/** Space between a new node and its neighbours. */
const GAP = 48;

type Box = { x: number; y: number; width: number; height: number };
type Side = "left" | "right";

/** A placer for new nodes beside `anchor`: each call returns the next free spot on that side, and takes it. */
export async function placerBeside(
  ctx: QueryCtx,
  anchor: Doc<"nodes">,
): Promise<(side: Side, size: NodeSize) => { x: number; y: number }> {
  const nodes = await ctx.db
    .query("nodes")
    .withIndex("by_projectId_and_deletedAt", (q) => q.eq("projectId", anchor.projectId).eq("deletedAt", undefined))
    .take(2000);
  const taken: Box[] = nodes.map((n) => ({ ...n.position, ...(n.size ?? DEFAULT_SIZES[n.data.type]) }));
  const anchorSize = anchor.size ?? DEFAULT_SIZES[anchor.data.type];
  const next = { left: anchor.position.y, right: anchor.position.y };

  return (side, size) => {
    const x = side === "left" ? anchor.position.x - GAP * 2 - size.width : anchor.position.x + anchorSize.width + GAP * 2;
    let y = next[side];
    // Down past anything in the way.
    for (let tries = 0; tries < 50; tries++) {
      const blocking = taken.find((t) => overlaps(t, { x, y, ...size }));
      if (!blocking) break;
      y = blocking.y + blocking.height + GAP;
    }
    taken.push({ x, y, ...size });
    next[side] = y + size.height + GAP;
    return { x, y };
  };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;
}
