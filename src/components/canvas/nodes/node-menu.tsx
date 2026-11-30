"use client";

import { useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { Copy, Download, Ellipsis, ExternalLink, Maximize2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

const item =
  "corner-squircle flex cursor-pointer items-center gap-2 rounded-[14px] px-2 py-1.5 outline-none hover:bg-background-4";

/** A card's … menu. */
export function NodeMenu({
  onFocus,
  opensAtLabel,
  onCopy,
  onDownload,
  onDelete,
}: {
  /** Shows the node full screen, or opens it where it lives. */
  onFocus?: () => void;
  /** Set when it opens elsewhere: the item's label ("Open in Google Docs"). */
  opensAtLabel?: string;
  /** Copies it as markdown. */
  onCopy?: () => void;
  /** Downloads it as a markdown file. */
  onDownload?: () => void;
  onDelete?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <Menu.Root open={menuOpen} onOpenChange={setMenuOpen}>
      <Menu.Trigger
        onMouseDown={(e) => e.stopPropagation()}
        className={cn(
          "nodrag flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md transition-opacity",
          menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
      >
        <Ellipsis className="size-3" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="start" className="z-50">
          <Menu.Popup
            className="corner-squircle w-44 rounded-4xl bg-white p-1.5 text-body-sm text-fg-primary shadow-large outline-none"
          >
            {onFocus && (
              <Menu.Item className={item} onClick={onFocus}>
                {opensAtLabel ? <ExternalLink className="size-3" /> : <Maximize2 className="size-3" />}
                {opensAtLabel ?? "Focus"}
              </Menu.Item>
            )}
            {onCopy && (
              <Menu.Item className={item} onClick={onCopy}>
                <Copy className="size-3" />
                Copy as markdown
              </Menu.Item>
            )}
            {onDownload && (
              <Menu.Item className={item} onClick={onDownload}>
                <Download className="size-3" />
                Download
              </Menu.Item>
            )}
            {onDelete && (
              <Menu.Item className={cn(item, "text-destructive")} onClick={onDelete}>
                <Trash2 className="size-3" />
                Delete node
              </Menu.Item>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
