"use client";

import { useRef, type ReactNode } from "react";
import { ContextMenu } from "@base-ui/react/context-menu";
import { FileUp, Maximize, Network } from "lucide-react";
import { findShortcut, type ShortcutId } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { NODE_META } from "@/components/nodes/meta";
import { ShortcutKeys } from "@/components/ui/shortcut-keys";
import { RenderIf } from "@/components/shared/render-if";
import { popupDivider, popupSection, popupSurface } from "@/components/layout/sidebar/popover-styles";

type Point = { x: number; y: number };

/*
 * Right-click on empty canvas: add a chat, a document, or an image or PDF
 * from your computer where you clicked, tidy up, zoom to fit. Each row
 * shows its key. Nodes, connections and the selection box stop the
 * right-click before it gets here (they have none of their own yet), so
 * it opens on the empty canvas only.
 */
export function CanvasContextMenu({
  onAdd,
  onAddFile,
  onTidy,
  onZoomToFit,
  children,
}: {
  /** Adds a node with its header at a point on screen. */
  onAdd: (type: "chat" | "document", at: Point) => void;
  /** Opens the file picker, for files to add at a point on screen. */
  onAddFile: (at: Point) => void;
  onTidy: () => void;
  onZoomToFit: () => void;
  /** The canvas. */
  children: ReactNode;
}) {
  // Where the menu was opened, for the node it adds.
  const openedAt = useRef<Point>({ x: 0, y: 0 });
  const ChatIcon = NODE_META.chat.icon;
  const DocumentIcon = NODE_META.document.icon;

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={<div />}
        className="absolute inset-0"
        onContextMenu={(e) => (openedAt.current = { x: e.clientX, y: e.clientY })}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Positioner className="z-50">
          <ContextMenu.Popup className={cn(popupSurface, "w-60")}>
            <div className={popupSection}>
              <Row icon={<ChatIcon />} label="Add chat" shortcut="new-chat" onClick={() => onAdd("chat", openedAt.current)} />
              <Row
                icon={<DocumentIcon />}
                label="Add document"
                shortcut="new-document"
                onClick={() => onAdd("document", openedAt.current)}
              />
              <Row icon={<FileUp />} label="Add image or PDF…" onClick={() => onAddFile(openedAt.current)} />
            </div>
            <ContextMenu.Separator className={popupDivider} />
            <div className={popupSection}>
              <Row icon={<Network />} label="Tidy up" shortcut="tidy" onClick={onTidy} />
              <Row icon={<Maximize />} label="Zoom to fit" onClick={onZoomToFit} />
            </div>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/** A menu row: the icon on a small tile, the label, and its key on the right. */
function Row({
  icon,
  label,
  shortcut,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  shortcut?: ShortcutId;
  onClick: () => void;
}) {
  const keys = shortcut && findShortcut(shortcut);
  return (
    <ContextMenu.Item
      onClick={onClick}
      className="corner-squircle flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-[14px] px-1.5 text-body-sm text-fg-primary outline-none select-none data-highlighted:bg-transparent-hover"
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-component text-fg-secondary [&_svg]:size-3.5">
        {icon}
      </span>
      <span className="flex-1 truncate">{label}</span>
      <RenderIf condition={!!keys}>{keys && <ShortcutKeys shortcut={keys} />}</RenderIf>
    </ContextMenu.Item>
  );
}
