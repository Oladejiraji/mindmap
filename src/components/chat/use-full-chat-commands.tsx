"use client";

import { useCommands } from "@/lib/commands/registry";
import { ContentIcon } from "@/components/icons/content-icon";
import { MinimizeIcon } from "@/components/icons/maximize-icons";

/** The full-screen chat's commands: show or hide the document beside it, and go back to the panel. */
export function useFullChatCommands({
  docOpen,
  onDocOpenChange,
  onCollapse,
}: {
  docOpen: boolean;
  onDocOpenChange: (open: boolean) => void;
  onCollapse: () => void;
}) {
  useCommands("node-chat", () => [
    {
      id: "full-chat:document",
      title: docOpen ? "Hide document" : "Show document",
      keywords: ["content", "sheet", "side"],
      icon: <ContentIcon />,
      run: () => onDocOpenChange(!docOpen),
    },
    {
      id: "full-chat:collapse",
      title: "Back to panel",
      group: "navigation",
      keywords: ["exit", "minimize", "close", "full screen"],
      icon: <MinimizeIcon />,
      run: onCollapse,
    },
  ]);
}
