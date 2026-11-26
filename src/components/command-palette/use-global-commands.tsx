"use client";

import { useRouter } from "next/navigation";
import { PartyPopper } from "lucide-react";
import { useCommands } from "@/lib/commands/registry";
import { routes } from "@/lib/routes";
import { FolderPlusIcon } from "@/components/icons/folder-icons";
import { HomeIcon } from "@/components/icons/sidebar-toggle";
import { SETTINGS_PAGES } from "@/components/layout/settings/settings-pages";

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
      keywords: ["projects", "all"],
      icon: <HomeIcon />,
      run: () => router.push(routes.home),
    },
    ...SETTINGS_PAGES.map((page) => ({
      id: `settings:${page.href}`,
      title: `${page.title} settings`,
      keywords: ["settings", "preferences"],
      icon: page.icon,
      run: () => router.push(page.href),
    })),
    {
      id: "get-started",
      title: "Get started",
      keywords: ["help", "guide", "how"],
      icon: <PartyPopper />,
      run: () => router.push(routes.getStarted),
    },
  ]);
}
