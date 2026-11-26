"use client";

import { X } from "lucide-react";
import { useCommands } from "@/lib/commands/registry";
import type { Command } from "@/lib/commands/types";
import { ChatIcon } from "@/components/icons/chat-icon";
import { ContentIcon } from "@/components/icons/content-icon";
import { MaximizeIcon } from "@/components/icons/maximize-icons";

/** The side panel's commands: switch between its document and chat, go full screen, close it. */
export function usePanelCommands({
  open,
  tab,
  setTab,
  onClose,
  onFullScreen,
}: {
  /** The panel stays mounted while it animates shut; its commands go when it closes. */
  open: boolean;
  tab: "content" | "chat";
  setTab: (tab: "content" | "chat") => void;
  onClose: () => void;
  onFullScreen?: () => void;
}) {
  useCommands("node", () => {
    if (!open) return [];
    const commands: Command[] = [
      tab === "content"
        ? { id: "panel:chat", title: "Go to chat", keywords: ["ask", "ai", "tab"], icon: <ChatIcon />, run: () => setTab("chat") }
        : { id: "panel:content", title: "Go to document", keywords: ["content", "edit", "tab"], icon: <ContentIcon />, run: () => setTab("content") },
    ];
    if (onFullScreen) {
      commands.push({
        id: "panel:full-screen",
        title: "Open chat full screen",
        keywords: ["expand", "focus", "maximize"],
        icon: <MaximizeIcon />,
        run: onFullScreen,
      });
    }
    commands.push({ id: "panel:close", title: "Close panel", icon: <X />, shortcut: "close-panel", run: onClose });
    return commands;
  });
}
