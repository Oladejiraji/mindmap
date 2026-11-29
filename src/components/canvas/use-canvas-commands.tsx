"use client";

import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { Copy, Download, FolderDown, Keyboard, Maximize, PanelRightOpen, Sparkles, Trash2 } from "lucide-react";
import type { Doc, Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { useCommands } from "@/lib/commands/registry";
import type { Command } from "@/lib/commands/types";
import { branchMarkdown, downloadMarkdown, markdownFileName } from "@/lib/export-markdown";
import { handleError } from "@/lib/handle-error";
import { routes } from "@/lib/routes";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { BranchNodeIcon } from "@/components/icons/node-icons";
import type { ExportAction } from "./nodes";

/**
 * The canvas's commands, run by the same handlers as its shortcuts and
 * node menus: the project's (add a branch, tidy, download, delete), and the
 * node you're on's (the one open in the panel, else the selected one).
 * Only while the canvas is showing, not under a full-screen chat.
 */
export function useCanvasCommands({
  threadId,
  nodes,
  targetId,
  panelId,
  canvasShown,
  createBranch,
  tidy,
  zoomToFit,
  togglePanel,
  toggleShortcuts,
  exportNode,
  deleteNode,
}: {
  threadId: Id<"threads">;
  nodes: Doc<"nodes">[] | undefined;
  /** The node commands act on: the one in the panel, else the selected one. */
  targetId: string | null;
  /** The node open in the side panel, if any. */
  panelId: string | null;
  canvasShown: boolean;
  createBranch: (parentId: Id<"nodes">) => void;
  tidy: () => void;
  zoomToFit: () => void;
  togglePanel: (nodeId: Id<"nodes">) => void;
  toggleShortcuts: () => void;
  exportNode: (nodeId: string, how: ExportAction) => void;
  deleteNode: (nodeId: string) => void;
}) {
  const router = useRouter();
  const { data: thread } = useAuthedConvexQuery(api.threads.get, { threadId });
  const removeThread = useMutation(api.threads.remove);

  useCommands("node", () => {
    const node = canvasShown ? nodes?.find((n) => n._id === targetId) : undefined;
    if (!node || !nodes) return [];
    const hasChildren = nodes.some((n) => n.parentId === node._id);
    const commands: Command[] = [];
    if (panelId !== node._id) {
      commands.push({
        id: "node:open-panel",
        title: `Open “${node.title}” in panel`,
        group: "navigation",
        keywords: ["document", "chat", "edit"],
        icon: <PanelRightOpen />,
        shortcut: "toggle-panel",
        run: () => togglePanel(node._id),
      });
    }
    commands.push(
      {
        id: "node:copy",
        title: "Copy node as markdown",
        keywords: ["export", "clipboard"],
        icon: <Copy />,
        run: () => exportNode(node._id, "copy"),
      },
      {
        id: "node:download",
        title: "Download node",
        keywords: ["export", "markdown", "file"],
        icon: <Download />,
        run: () => exportNode(node._id, "download"),
      },
    );
    if (hasChildren) {
      commands.push({
        id: "node:download-branch",
        title: "Download node with branches",
        keywords: ["export", "markdown", "file", "subtree"],
        icon: <FolderDown />,
        run: () => exportNode(node._id, "branch"),
      });
    }
    // Like its menu: only a node with nothing under it, and never the root.
    if (!hasChildren && node.parentId) {
      commands.push({
        id: "node:delete",
        title: "Delete node",
        keywords: ["remove"],
        icon: <Trash2 />,
        confirm: {
          title: `Delete “${node.title}”?`,
          description: "Its document and chat are deleted too. This can't be undone.",
          action: "Delete",
        },
        run: () => deleteNode(node._id),
      });
    }
    return commands;
  });

  useCommands("canvas", () => {
    if (!canvasShown || !nodes) return [];
    const root = nodes.find((n) => n.parentId === null);
    const target = nodes.find((n) => n._id === targetId);
    const parent = target ?? root;
    const name = thread?.name || "Untitled";
    const commands: Command[] = [];
    if (parent) {
      commands.push({
        id: "canvas:add-branch",
        title: target ? `Add branch to “${target.title}”` : "Add branch",
        keywords: ["new", "child", "node"],
        icon: <BranchNodeIcon />,
        shortcut: "add-branch",
        run: () => createBranch(parent._id),
      });
    }
    if (target?.parentId) {
      const siblingOf = target.parentId;
      commands.push({
        id: "canvas:add-sibling",
        title: "Add sibling",
        keywords: ["new", "node", "next"],
        icon: <BranchNodeIcon />,
        shortcut: "add-sibling",
        run: () => createBranch(siblingOf),
      });
    }
    commands.push(
      { id: "canvas:tidy", title: "Tidy up", keywords: ["layout", "arrange"], icon: <Sparkles />, shortcut: "tidy", run: tidy },
      { id: "canvas:fit", title: "Zoom to fit", keywords: ["view", "all", "center"], icon: <Maximize />, run: zoomToFit },
      {
        id: "canvas:download",
        title: "Download project",
        keywords: ["export", "markdown", "file"],
        icon: <Download />,
        run: () => root && downloadMarkdown(markdownFileName(name), branchMarkdown(nodes, root._id)),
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
          removeThread({ threadId }).catch((err) => handleError(err, "Failed to delete project"));
        },
      },
    );
    return commands;
  });
}
