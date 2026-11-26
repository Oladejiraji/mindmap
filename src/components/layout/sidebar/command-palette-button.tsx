"use client";

import { Search } from "lucide-react";
import { openCommandPalette } from "@/lib/commands/registry";
import { cn } from "@/lib/utils";
import { Tip } from "@/components/ui/tooltip";

/** The sidebar's search button: opens the command palette (also ⌘K). */
export function CommandPaletteButton({ className }: { className?: string }) {
  return (
    <Tip label="Search  ⌘K">
      <button
        type="button"
        aria-label="Search"
        aria-keyshortcuts="Meta+K"
        onClick={openCommandPalette}
        className={cn(
          "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-tertiary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-secondary focus-visible:ring-3 focus-visible:ring-ring/50",
          className,
        )}
      >
        <Search className="size-4" />
      </button>
    </Tip>
  );
}
