"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Doc, Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { navRowActiveOnCard } from "@/components/layout/sidebar/nav-row";
import { nodeMeta } from "@/components/nodes/meta";
import { routes } from "@/lib/routes";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { cn } from "@/lib/utils";

/** A project's nodes by name, each group with its members under it. Each opens in focus. */
export function NodeList({ projectId }: { projectId: Id<"projects"> }) {
  const { data: nodes } = useAuthedConvexQuery(api.nodes.list, { projectId });
  const focusId = useSearchParams().get("focus");

  const rows = useMemo(() => {
    if (!nodes) return [];
    const byTitle = (a: Doc<"nodes">, b: Doc<"nodes">) =>
      a.title.localeCompare(b.title);
    const groups = new Set(
      nodes.filter((n) => n.data.type === "group").map((n) => n._id),
    );
    const top = nodes
      .filter((n) => !n.groupId || !groups.has(n.groupId))
      .sort(byTitle);
    return top.flatMap((node) => [
      { node, depth: 0 },
      ...nodes
        .filter((n) => n.groupId === node._id)
        .sort(byTitle)
        .map((member) => ({ node: member, depth: 1 })),
    ]);
  }, [nodes]);

  if (rows.length === 0)
    return (
      <p className="px-2 py-1 text-body-sm text-fg-tertiary">
        Nothing on the canvas yet.
      </p>
    );

  return (
    <div className="flex flex-col gap-0.5">
      {rows.map(({ node, depth }) => {
        const Icon = nodeMeta(node).icon;
        return (
          <Link
            key={node._id}
            href={routes.focus(projectId, node._id)}
            className={cn(
              // Shared nav row; on a white card its active pill uses the card variant.
              "corner-squircle flex h-8 items-center gap-2 rounded-2xl pr-2 text-body-sm font-semimedium transition-colors",
              focusId === node._id
                ? navRowActiveOnCard
                : "hover:bg-transparent-hover text-sidebar-accent-foreground/90",
            )}
            style={{ paddingLeft: depth * 16 + 8 }}
          >
            <Icon className="size-3.5 shrink-0 text-fg-secondary" />
            <span className="truncate">{node.title}</span>
          </Link>
        );
      })}
    </div>
  );
}
