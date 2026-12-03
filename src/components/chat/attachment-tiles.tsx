"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { PROVIDERS, type ProviderName } from "@convex-lib/integrations";
import { PROVIDER_ICONS } from "@/components/integrations/provider-icons";
import { NODE_META } from "@/components/nodes/meta";
import { Spinner } from "@/components/ui/spinner";
import { Tip } from "@/components/ui/tooltip";
import { RenderIf } from "@/components/shared/render-if";
import { cn } from "@/lib/utils";

/*
 * Files attached to a message, as tiles: an image as itself, a PDF as its
 * first page with its page count, a markdown file as a card with its name
 * and first lines fading out, a linked doc as its provider's mark beside
 * its title. In the composer they spring in, show a
 * spinner while they upload, and have × on hover; on a sent message they
 * open their node. After the tiles in rndr-ai-demo's composer.
 */

export type TileData = {
  key: string;
  kind: "image" | "pdf" | "document" | "linkedDoc";
  title: string;
  /** The picture to show: the image, or a PDF's first page. */
  thumbnail?: string;
  /** A document's first lines. */
  excerpt?: string;
  pageCount?: number;
  /** Where a linked doc is from. */
  provider?: ProviderName;
  /** Still uploading: a spinner over it, and it can't be opened. */
  busy?: boolean;
  /** Why it couldn't be attached (a link to a doc that isn't there), shown on it. */
  problem?: string;
  /** The tile it took the place of (its link was edited), so it stays put rather than leaving and springing in again. */
  slot?: string;
};

export function AttachmentTiles({
  tiles,
  size = "default",
  ghost = false,
  onRemove,
  onOpen,
  className,
}: {
  tiles: TileData[];
  /** "small" on a sent message. */
  size?: "default" | "small";
  /** A dashed stand-in where dragged files will land. */
  ghost?: boolean;
  onRemove?: (key: string) => void;
  onOpen?: (key: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      <AnimatePresence initial={false}>
        {tiles.map((tile) => (
          <motion.div
            key={tile.slot ?? tile.key}
            layout
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }}
            transition={{ type: "spring", duration: 0.35, bounce: 0.2 }}
          >
            <Tile tile={tile} size={size} onRemove={onRemove} onOpen={onOpen} />
          </motion.div>
        ))}
        {ghost && (
          <motion.div
            key="ghost"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0 } }}
            className="flex size-20 items-center justify-center rounded-xl border border-dashed border-primary/50 bg-primary/4 text-caption-base text-fg-tertiary"
          >
            Drop
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** One tile on its own, for a list that loads each tile's data itself (a sent message's). */
export function AttachmentTile(props: {
  tile: TileData;
  size?: "default" | "small";
  onOpen?: (key: string) => void;
}) {
  return <Tile size="default" {...props} />;
}

function Tile({
  tile,
  size,
  onRemove,
  onOpen,
}: {
  tile: TileData;
  size: "default" | "small";
  onRemove?: (key: string) => void;
  onOpen?: (key: string) => void;
}) {
  const small = size === "small";
  const box =
    tile.kind === "linkedDoc"
      ? small
        ? "h-12 max-w-60"
        : "h-14 max-w-64"
      : tile.kind === "document"
        ? small
          ? "h-14 w-40"
          : "h-20 w-50"
        : small
          ? "size-14"
          : "size-20";
  const openable = !!onOpen && !tile.busy;

  const body: ReactNode =
    tile.kind === "linkedDoc" ? (
      <LinkCard tile={tile} small={small} />
    ) : tile.kind === "document" ? (
      <DocumentCard tile={tile} small={small} />
    ) : tile.thumbnail ? (
      // eslint-disable-next-line @next/next/no-img-element -- a local or stored file; next/image needs known hosts and sizes
      <img src={tile.thumbnail} alt={tile.title} draggable={false} className={cn("size-full", tile.kind === "pdf" ? "object-cover object-top" : "object-cover")} />
    ) : (
      <span className="flex size-full items-center justify-center bg-background-2 text-fg-tertiary">
        {tile.kind === "pdf" ? <PdfMark /> : <ImageIcon />}
      </span>
    );

  return (
    <Tip label={tile.title} side="top">
      <div
        role={openable ? "button" : undefined}
        tabIndex={openable ? 0 : undefined}
        onClick={openable ? () => onOpen(tile.key) : undefined}
        onKeyDown={
          openable
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(tile.key);
                }
              }
            : undefined
        }
        className={cn(
          "group/tile relative shrink-0 overflow-hidden rounded-xl bg-white shadow-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          box,
          openable && "cursor-pointer",
        )}
      >
        {body}
        <RenderIf condition={tile.kind === "pdf" && !!tile.pageCount && !small}>
          <span className="absolute bottom-1 left-1 rounded-md bg-foreground/70 px-1 text-caption-base font-medium text-background">
            {tile.pageCount} {tile.pageCount === 1 ? "page" : "pages"}
          </span>
        </RenderIf>
        <RenderIf condition={!!tile.busy && tile.kind !== "linkedDoc"}>
          <span className="absolute inset-0 flex items-center justify-center bg-background/50">
            <Spinner className="size-4" />
          </span>
        </RenderIf>
        <RenderIf condition={!!onRemove}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove?.(tile.key);
            }}
            aria-label={`Remove ${tile.title}`}
            className="absolute top-1 right-1 flex size-5 cursor-pointer items-center justify-center rounded-full bg-foreground/60 text-background opacity-0 outline-none transition-opacity group-hover/tile:opacity-100 hover:bg-foreground/80 focus-visible:opacity-100"
          >
            <X className="size-3" strokeWidth={2.5} />
          </button>
        </RenderIf>
      </div>
    </Tip>
  );
}

/** A linked doc: its provider's mark (a spinner while it's read), its title, and where it's from. */
function LinkCard({ tile, small }: { tile: TileData; small: boolean }) {
  const Icon = tile.provider ? PROVIDER_ICONS[tile.provider] : NODE_META.linkedDoc.icon;
  return (
    <div className="flex h-full items-center gap-2.5 py-2 pr-4 pl-2">
      <span className={cn("flex shrink-0 items-center justify-center rounded-lg bg-background-2", small ? "size-8" : "size-10")}>
        {tile.busy ? <Spinner className="size-4" /> : <Icon className={small ? "size-4" : "size-5"} />}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-body-sm font-medium text-fg-primary">{tile.title}</span>
        <span className={cn("block truncate text-caption-lg", tile.problem ? "text-destructive" : "text-fg-tertiary")}>
          {tile.problem ?? (tile.provider ? PROVIDERS[tile.provider].label : NODE_META.linkedDoc.label)}
        </span>
      </span>
    </div>
  );
}

/** A markdown file: its name, then its first lines fading out. */
function DocumentCard({ tile, small }: { tile: TileData; small: boolean }) {
  const Icon = NODE_META.document.icon;
  return (
    <div className="size-full p-2 [mask-image:linear-gradient(to_bottom,black_45%,transparent_95%)]">
      <p className="flex items-center gap-1 pb-1 text-caption-lg font-medium text-fg-primary">
        <Icon className="size-3 shrink-0 text-fg-tertiary" />
        <span className="truncate">{tile.title}</span>
      </p>
      <RenderIf condition={!small}>
        <p className="line-clamp-3 text-caption-base whitespace-pre-wrap text-fg-tertiary">{tile.excerpt}</p>
      </RenderIf>
    </div>
  );
}

function PdfMark() {
  const Icon = NODE_META.pdf.icon;
  return <Icon className="size-5" />;
}

function ImageIcon() {
  const Icon = NODE_META.image.icon;
  return <Icon className="size-5" strokeWidth={1.5} />;
}
