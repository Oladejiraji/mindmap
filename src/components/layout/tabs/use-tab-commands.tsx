"use client";

import { RotateCcw, Search, TextCursorInput, X } from "lucide-react";
import { useCommands } from "@/lib/commands/registry";
import { FolderPlusIcon } from "@/components/icons/folder-icons";
import type { TabShortcutActions } from "./use-tab-shortcuts";

/**
 * The tabs' commands, run by the same actions as their ⌥ shortcuts. New
 * project replaces the global one here, so closing it returns to this tab.
 */
export function useTabCommands(
  actions: TabShortcutActions,
  {
    canClose,
    renameCurrent,
  }: {
    /** Whether the tab you're on can be closed (pinned ones can't). */
    canClose: boolean;
    /** Renames the project you're on, in its tab; absent off a project. */
    renameCurrent?: () => void;
  },
) {
  useCommands("page", () => [
    {
      id: "new-project",
      title: "New project",
      keywords: ["create", "start", "chat", "tab"],
      icon: <FolderPlusIcon />,
      shortcut: "new-project",
      run: actions.newProject,
    },
    ...(renameCurrent
      ? [
          {
            id: "rename-project",
            title: "Rename project",
            keywords: ["title", "name"],
            icon: <TextCursorInput />,
            run: renameCurrent,
          },
        ]
      : []),
    {
      id: "search-tabs",
      title: "Search tabs",
      keywords: ["switch", "open"],
      icon: <Search />,
      shortcut: "search-tabs",
      run: actions.openSearch,
    },
    ...(canClose
      ? [{ id: "close-tab", title: "Close tab", icon: <X />, shortcut: "close-tab" as const, run: actions.closeCurrent }]
      : []),
    {
      id: "reopen-tab",
      title: "Reopen closed tab",
      keywords: ["undo", "restore"],
      icon: <RotateCcw />,
      shortcut: "reopen-tab",
      run: actions.reopenClosed,
    },
  ]);
}
