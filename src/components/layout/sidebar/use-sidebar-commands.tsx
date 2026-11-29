"use client";

import { PanelLeft } from "lucide-react";
import { useCommands } from "@/lib/commands/registry";
import { useSidebar } from "@/components/ui/sidebar";

/** The sidebar's commands: showing or hiding it. */
export function useSidebarCommands() {
  const { toggleSidebar } = useSidebar();
  useCommands("global", () => [
    {
      id: "toggle-sidebar",
      title: "Toggle sidebar",
      keywords: ["hide", "show"],
      icon: <PanelLeft />,
      shortcut: "toggle-sidebar",
      run: toggleSidebar,
    },
  ]);
}
