"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { PaletteItem } from "@/lib/commands/palette-items";
import { findShortcut, type Shortcut } from "@/lib/shortcuts";
import { FolderPlusIcon } from "@/components/icons/folder-icons";
import { NODE_META } from "@/components/nodes/meta";
import { NodeTabIcon } from "@/components/icons/node-tab-icon";
import { RenderIf } from "@/components/shared/render-if";
import { ShortcutKeys } from "@/components/ui/shortcut-keys";
import { cn } from "@/lib/utils";
import { Highlighted } from "./highlighted";

/** One row of the palette: a command, a node, a project, or "start a chat". */
export function PaletteRow({
  id,
  item,
  terms,
  active,
  onHover,
  onPick,
}: {
  id: string;
  item: PaletteItem;
  /** The typed words, picked out in titles and snippets. */
  terms: readonly string[];
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  const { icon, title, detail, aside, shortcut } = describe(item);
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      onClick={onPick}
      className={cn(
        // 36px with one line: 8px, a 20px line, 8px. The icon sits on the
        // title's line, 12px in (18px from the palette's edge).
        "corner-squircle flex cursor-pointer items-start gap-2.5 rounded-[14px] px-3 py-2",
        active && "bg-foreground/6",
      )}
    >
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-fg-tertiary [&_svg]:size-4">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-h-5 min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-body-sm text-fg-primary">
            <Highlighted text={title} terms={terms} />
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {aside}
            {/* Only on the highlighted row, so the list stays quiet; the keys
                fit the 20px line, so the row doesn't change height. */}
            <RenderIf condition={active && !!shortcut}>
              {shortcut && <ShortcutKeys shortcut={shortcut} />}
            </RenderIf>
          </span>
        </span>
        <RenderIf condition={!!detail}>
          <span className="line-clamp-2 text-caption-lg text-fg-tertiary">
            <Highlighted text={detail ?? ""} terms={terms} />
          </span>
        </RenderIf>
      </span>
    </li>
  );
}

/** What a row shows for each kind of item. */
function describe(item: PaletteItem): {
  icon: ReactNode;
  title: string;
  detail?: string;
  /** Shown on the right of every row. */
  aside?: ReactNode;
  shortcut?: Shortcut;
} {
  switch (item.kind) {
    case "command": {
      const shortcut = item.command.shortcut && findShortcut(item.command.shortcut);
      return {
        icon: item.command.icon ?? <ChevronRight />,
        title: item.command.title,
        shortcut: shortcut || undefined,
      };
    }
    case "node": {
      const Icon = NODE_META[item.node.type].icon;
      return {
        icon: <Icon />,
        title: item.node.title,
        detail: item.node.snippet ?? undefined,
        aside: <span className="max-w-40 truncate text-caption-lg text-fg-tertiary">{item.node.project}</span>,
      };
    }
    case "project":
      return { icon: <NodeTabIcon />, title: item.project.name || "Untitled" };
    case "start-chat":
      return { icon: <FolderPlusIcon />, title: `Start a chat: “${item.text}”`, detail: "New project" };
  }
}
