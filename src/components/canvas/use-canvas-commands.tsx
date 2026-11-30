"use client";

import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { Copy, Download, ExternalLink, Group, Keyboard, Maximize, Maximize2, Redo2, Sparkles, Trash2, Undo2, Ungroup } from "lucide-react";
import type { Doc, Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { useCommands } from "@/lib/commands/registry";
import type { Command } from "@/lib/commands/types";
import { useExport } from "@/lib/export-markdown";
import { handleError } from "@/lib/handle-error";
import { routes } from "@/lib/routes";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { NODE_META, nodeMeta } from "@/components/nodes/meta";
import type { CanvasActions } from "./canvas-actions";

/**
 * The canvas's commands, run by the same actions as its cards and keys:
 * the selected node's (focus, delete), and the project's (add a chat or
 * document, zoom to fit, the shortcut list, delete the project). Only
 * while the canvas is showing, not under a node in focus.
 */
export function useCanvasCommands({
  projectId,
  nodes,
  selectedId,
  canvasShown,
  actions,
  groupSelection,
  addNode,
  tidy,
  undo,
  redo,
  zoomToFit,
  toggleShortcuts,
}: {
  projectId: Id<"projects">;
  nodes: Doc<"nodes">[] | undefined;
  /** The one node selected, if exactly one is. */
  selectedId: Id<"nodes"> | null;
  canvasShown: boolean;
  actions: CanvasActions;
  /** Groups the selected nodes. Undefined when they can't be grouped. */
  groupSelection?: () => void;
  /** Adds a node in the middle of the canvas. */
  addNode: (type: "chat" | "document") => void;
  tidy: () => void;
  undo: () => void;
  redo: () => void;
  zoomToFit: () => void;
  toggleShortcuts: () => void;
}) {
  const router = useRouter();
  const { data: project } = useAuthedConvexQuery(api.projects.get, { projectId });
  const removeProject = useMutation(api.projects.remove);
  const exports = useExport();

  useCommands("node", () => {
    if (!canvasShown) return [];
    if (groupSelection) {
      return [
        { id: "node:group", title: "Group selection", keywords: ["box", "together"], icon: <Group />, shortcut: "group", run: groupSelection },
      ] satisfies Command[];
    }
    const node = nodes?.find((n) => n._id === selectedId);
    if (!node) return [];
    if (node.data.type === "group") {
      const boxed = node.data.look === "box";
      return [
        {
          id: "group:look",
          title: boxed ? "Show group as a card" : "Show group as a box",
          keywords: ["look", "frame"],
          icon: <Group />,
          run: () => actions.setLook(node._id, boxed ? "loose" : "box"),
        },
        { id: "group:ungroup", title: "Ungroup", keywords: ["split"], icon: <Ungroup />, shortcut: "ungroup", run: () => actions.ungroup(node._id) },
        { id: "group:delete", title: "Delete group and nodes", keywords: ["remove"], icon: <Trash2 />, run: () => actions.remove([node._id]) },
      ] satisfies Command[];
    }
    const opensAt = nodeMeta(node).opensAt?.(node);
    return [
      {
        id: "node:focus",
        title: opensAt ? `${opensAt.label}: “${node.title}”` : `Focus “${node.title}”`,
        group: "navigation",
        keywords: ["open", "full screen", "expand"],
        icon: opensAt ? <ExternalLink /> : <Maximize2 />,
        shortcut: "focus-node",
        run: () => actions.focus(node._id),
      },
      {
        id: "node:copy",
        title: "Copy node as markdown",
        keywords: ["export", "clipboard"],
        icon: <Copy />,
        run: () => void exports.copyNode(node._id),
      },
      {
        id: "node:download",
        title: "Download node",
        keywords: ["export", "markdown", "file"],
        icon: <Download />,
        run: () => void exports.downloadNode(node._id, node.title),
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
    const ChatIcon = NODE_META.chat.icon;
    const DocumentIcon = NODE_META.document.icon;
    return [
      {
        id: "canvas:new-chat",
        title: "New chat",
        keywords: ["add", "node", "ask", "ai"],
        icon: <ChatIcon />,
        shortcut: "new-chat",
        run: () => addNode("chat"),
      },
      {
        id: "canvas:new-document",
        title: "New document",
        keywords: ["add", "node", "write", "notes"],
        icon: <DocumentIcon />,
        shortcut: "new-document",
        run: () => addNode("document"),
      },
      { id: "canvas:tidy", title: "Tidy up", keywords: ["layout", "arrange"], icon: <Sparkles />, shortcut: "tidy", run: tidy },
      { id: "canvas:undo", title: "Undo", keywords: ["back", "revert"], icon: <Undo2 />, shortcut: "undo", run: undo },
      { id: "canvas:redo", title: "Redo", keywords: ["again"], icon: <Redo2 />, shortcut: "redo", run: redo },
      { id: "canvas:fit", title: "Zoom to fit", keywords: ["view", "all", "center"], icon: <Maximize />, run: zoomToFit },
      {
        id: "canvas:download",
        title: "Download project",
        keywords: ["export", "markdown", "file"],
        icon: <Download />,
        run: () => void exports.downloadProject(projectId, name),
      },
      {
        id: "canvas:shortcuts",
        title: "Show canvas shortcuts",
        keywords: ["keys", "help", "hotkeys"],
        icon: <Keyboard />,
        shortcut: "canvas-shortcuts",
        run: toggleShortcuts,
      },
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
