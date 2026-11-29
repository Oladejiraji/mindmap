"use client";

import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { Maximize, Maximize2, Trash2 } from "lucide-react";
import type { Doc, Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { useCommands } from "@/lib/commands/registry";
import type { Command } from "@/lib/commands/types";
import { handleError } from "@/lib/handle-error";
import { routes } from "@/lib/routes";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import type { CanvasActions } from "./canvas-actions";

/**
 * The canvas's commands, run by the same actions as its cards and keys:
 * the selected node's (focus, delete), and the project's (zoom to fit,
 * delete the project). Only while the canvas is showing, not under a node
 * in focus.
 */
export function useCanvasCommands({
  projectId,
  nodes,
  selectedId,
  canvasShown,
  actions,
  zoomToFit,
}: {
  projectId: Id<"projects">;
  nodes: Doc<"nodes">[] | undefined;
  /** The one node selected, if exactly one is. */
  selectedId: Id<"nodes"> | null;
  canvasShown: boolean;
  actions: CanvasActions;
  zoomToFit: () => void;
}) {
  const router = useRouter();
  const { data: project } = useAuthedConvexQuery(api.projects.get, { projectId });
  const removeProject = useMutation(api.projects.remove);

  useCommands("node", () => {
    const node = canvasShown ? nodes?.find((n) => n._id === selectedId) : undefined;
    if (!node) return [];
    return [
      {
        id: "node:focus",
        title: `Focus “${node.title}”`,
        group: "navigation",
        keywords: ["open", "full screen", "expand"],
        icon: <Maximize2 />,
        run: () => actions.focus(node._id),
      },
      {
        id: "node:delete",
        title: "Delete node",
        keywords: ["remove"],
        icon: <Trash2 />,
        run: () => actions.remove([node._id]),
      },
    ] satisfies Command[];
  });

  useCommands("canvas", () => {
    if (!canvasShown) return [];
    const name = project?.name || "Untitled";
    return [
      { id: "canvas:fit", title: "Zoom to fit", keywords: ["view", "all", "center"], icon: <Maximize />, run: zoomToFit },
      {
        id: "canvas:delete-project",
        title: "Delete project",
        keywords: ["remove"],
        icon: <Trash2 />,
        confirm: {
          title: `Delete “${name}”?`,
          description: "Every node in it, with its document and chat, is deleted. This can't be undone.",
          action: "Delete",
        },
        run: () => {
          router.push(routes.home);
          removeProject({ projectId }).catch((err) => handleError(err, "Failed to delete project"));
        },
      },
    ] satisfies Command[];
  });
}
