"use client";

import { useRouter } from "next/navigation";
import { PanelLeft } from "lucide-react";
import { useCommands } from "@/lib/commands/registry";
import { routes } from "@/lib/routes";
import { useSidebar } from "@/components/ui/sidebar";
import { LogoutIcon } from "@/components/icons/logout-icon";

/** The sidebar's commands: showing or hiding it, and signing out from its profile menu. */
export function useSidebarCommands() {
  const router = useRouter();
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
    {
      id: "sign-out",
      title: "Sign out",
      keywords: ["log out", "logout"],
      icon: <LogoutIcon />,
      run: () => router.push(routes.signOut),
    },
  ]);
}
