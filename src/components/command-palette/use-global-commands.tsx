"use client";

import { useRouter } from "next/navigation";
import { Keyboard, PartyPopper } from "lucide-react";
import { useCommands } from "@/lib/commands/registry";
import { openShortcutsPanel } from "@/lib/shortcuts-panel";
import { routes } from "@/lib/routes";
import { FolderPlusIcon } from "@/components/icons/folder-icons";
import { HomeIcon } from "@/components/icons/sidebar-toggle";
import { settingsCommands } from "@/components/layout/settings/settings-pages";

/** Commands that work on every page: going places, and starting a project. */
export function useGlobalCommands() {
  const router = useRouter();
  useCommands("global", () => [
    {
      id: "new-project",
      title: "New project",
      keywords: ["create", "start", "chat"],
      icon: <FolderPlusIcon />,
      shortcut: "new-project",
      run: () => router.push(routes.newProject),
    },
    {
      id: "go-home",
      title: "Go to Home",
      group: "navigation",
      shortcut: "go-home",
      keywords: ["projects", "all"],
      icon: <HomeIcon />,
      run: () => router.push(routes.home),
    },
    {
      id: "keyboard-shortcuts",
      title: "Keyboard shortcuts",
      keywords: ["hotkeys", "keys", "help"],
      icon: <Keyboard />,
      shortcut: "all-shortcuts",
      run: openShortcutsPanel,
    },
    ...settingsCommands((href) => router.push(href)),
    {
      id: "get-started",
      title: "Get started",
      group: "navigation",
      shortcut: "go-get-started",
      keywords: ["help", "guide", "how"],
      icon: <PartyPopper />,
      run: () => router.push(routes.getStarted),
    },
  ]);
}
