"use client";

import type { Doc } from "@convex/dataModel";
import { api } from "@convex/api";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { formatRelativeTime } from "@/lib/format-time";

/*
 * Body of a tab's hover preview (define.app): the title with when it was
 * last active, then a two-line snippet: how many nodes the project has,
 * and their names. Rendered only while the preview is open, so the node
 * query runs on hover.
 */
export function TabPreview({ project }: { project: Doc<"projects"> }) {
  const { data: nodes } = useAuthedConvexQuery(api.nodes.list, { projectId: project._id });
  const named = nodes?.filter((n) => n.data.type !== "group").map((n) => n.title) ?? [];
  const snippet = nodes
    ? `${named.length} ${named.length === 1 ? "node" : "nodes"}${named.length ? `: ${named.join(", ")}` : ""}`
    : "Loading…";

  return (
    <div className="w-80 p-4">
      <div className="flex items-baseline gap-3">
        <p className="min-w-0 flex-1 truncate text-body-sm font-medium text-fg-primary">{project.name || "Untitled"}</p>
        <span className="shrink-0 text-caption-lg text-fg-tertiary">
          {formatRelativeTime(project.updatedAt ?? project._creationTime)}
        </span>
      </div>
      <p className="mt-2 line-clamp-2 text-body-sm text-fg-tertiary">{snippet}</p>
    </div>
  );
}
