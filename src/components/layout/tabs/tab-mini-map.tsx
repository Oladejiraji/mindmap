"use client";

import { useMemo } from "react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { nodeSize } from "@/components/nodes/meta";
import { Skeleton } from "@/components/ui/skeleton";
import { RenderIf } from "@/components/shared/render-if";

/*
 * A project's canvas in miniature, for recognising it at a glance: its
 * nodes as blocks where they sit, and the connections between them.
 * Static. Loading the nodes here also warms the cache, so opening the
 * project is quicker.
 */

// Space around the map, in canvas units.
const PADDING = 80;

export function TabMiniMap({ projectId }: { projectId: Id<"projects"> }) {
  const { data: nodes } = useAuthedConvexQuery(api.nodes.list, { projectId });
  const { data: edges } = useAuthedConvexQuery(api.edges.list, { projectId });

  const map = useMemo(() => {
    if (!nodes?.length) return null;
    const blocks = nodes.map((n) => ({ id: n._id, group: n.data.type === "group", ...n.position, ...nodeSize(n) }));
    const byId = new Map(blocks.map((b) => [b.id as string, b]));
    const minX = Math.min(...blocks.map((b) => b.x)) - PADDING;
    const minY = Math.min(...blocks.map((b) => b.y)) - PADDING;
    const width = Math.max(...blocks.map((b) => b.x + b.width)) + PADDING - minX;
    const height = Math.max(...blocks.map((b) => b.y + b.height)) + PADDING - minY;
    // From the middle of the source's right edge to the middle of the target's left edge.
    const lines = (edges ?? []).flatMap((edge) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return [];
      const x1 = from.x + from.width;
      const y1 = from.y + from.height / 2;
      const x2 = to.x;
      const y2 = to.y + to.height / 2;
      const mid = (x1 + x2) / 2;
      return [{ id: edge._id, d: `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}` }];
    });
    return { viewBox: `${minX} ${minY} ${width} ${height}`, blocks, lines };
  }, [nodes, edges]);

  return (
    <div aria-hidden className="aspect-4/3 overflow-hidden rounded-xl bg-background-2">
      <RenderIf condition={!nodes}>
        <Skeleton className="size-full rounded-none bg-component-hover" />
      </RenderIf>
      <RenderIf condition={!!map}>
        <svg viewBox={map?.viewBox} preserveAspectRatio="xMidYMid meet" className="size-full">
          {map?.lines.map((line) => (
            <path
              key={line.id}
              d={line.d}
              fill="none"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              className="stroke-foreground/20"
            />
          ))}
          {map?.blocks.map((block) => (
            <rect
              key={block.id}
              x={block.x}
              y={block.y}
              width={block.width}
              height={block.height}
              rx={24}
              className={block.group ? "fill-foreground/5" : "fill-foreground/15"}
            />
          ))}
        </svg>
      </RenderIf>
    </div>
  );
}
