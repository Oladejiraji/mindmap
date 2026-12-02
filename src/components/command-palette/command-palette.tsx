"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { Search } from "lucide-react";
import { api } from "@convex/api";
import {
  collectCommands,
  setCommandPaletteOpen,
  toggleCommandPalette,
  useCommandPalette,
} from "@/lib/commands/registry";
import {
  PALETTE_FILTERS,
  paletteGroups,
  type PaletteFilter,
  type PaletteItem,
  type SearchResults,
} from "@/lib/commands/palette-items";
import type { Command } from "@/lib/commands/types";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { cn } from "@/lib/utils";
import { projectIdFromPath, routes } from "@/lib/routes";
import { useElementHeight } from "@/hooks/use-element-height";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { RenderIf } from "@/components/shared/render-if";
import { Kbd } from "@/components/ui/kbd";
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, ReturnIcon } from "@/components/icons/arrow-icons";
import { Skeleton } from "@/components/ui/skeleton";
import { PalettePreview } from "./palette-preview";
import { PaletteRow } from "./palette-row";
import { useGlobalCommands } from "./use-global-commands";
import { useSequenceShortcuts } from "./use-sequence-shortcuts";

/*
 * ⌘K (Ctrl+K), from anywhere: the commands for where you are, and a
 * search of your nodes and projects. Each page and feature adds its own
 * commands (lib/commands/registry); this only lists and runs them. ↑/↓
 * move, ←/→ switch the filter (All, Chats, Documents, Projects, Commands), Enter runs, Esc
 * closes; the footer says so. A command's shortcut shows on its row while
 * it's highlighted, and a document its opening, in a card beside the
 * palette (palette-preview). A command that can't be undone asks
 * first, here, so the features adding commands don't each need a dialog.
 */

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const { open, sources } = useCommandPalette();
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [filter, setFilter] = useState<PaletteFilter>("all");
  const [confirming, setConfirming] = useState<Command | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  // Whether it closed because something was picked: then what runs (a rename
  // field, a popover) keeps the focus, instead of it going back.
  const pickedRef = useRef(false);
  const listId = useId();
  const [contentRef, contentHeight] = useElementHeight();
  useGlobalCommands();
  useSequenceShortcuts();

  // ⌘K from anywhere, typing included: it's the way in.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.code !== "KeyK" ||
        !(e.metaKey || e.ctrlKey) ||
        e.altKey ||
        e.shiftKey
      )
        return;
      e.preventDefault();
      toggleCommandPalette();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // While the next results load, the last ones stay, so the list doesn't flash.
  const [shown, setShown] = useState<{
    query: string;
    results: SearchResults;
  } | null>(null);
  // Start fresh each time it opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery("");
      setFilter("all");
      setHighlight(0);
      setShown(null);
    }
  }

  const text = query.trim();
  const projectId = projectIdFromPath(pathname);
  const { data: found } = useAuthedConvexQuery(
    api.search.search,
    open && text ? { query: text, ...(projectId && { projectId }) } : "skip",
  );
  if (found && found !== shown?.results)
    setShown({ query: text, results: found });
  const { data: projects } = useAuthedConvexQuery(
    api.projects.list,
    open ? {} : "skip",
  );
  // Chats, Documents or Files with nothing typed: your recent ones of that kind.
  const recentKind = filter === "chat" || filter === "document" || filter === "file" ? filter : null;
  const { data: recentNodes } = useAuthedConvexQuery(
    api.search.recent,
    open && !text && recentKind ? { kind: recentKind, ...(projectId && { projectId }) } : "skip",
  );

  // Read now, not kept: each source returns what applies to its latest state.
  const commands = open ? collectCommands(sources) : [];
  const groups = paletteGroups({
    query,
    commands,
    search: text ? shown?.results : undefined,
    recentProjects: projects ?? [],
    recentNodes,
    filter,
  });
  const items = groups.flatMap((group) => group.items);
  // Where each group's rows start in the list, for the arrow keys and row ids.
  const starts = groups.map((_, g) =>
    groups.slice(0, g).reduce((n, group) => n + group.items.length, 0),
  );
  const current = Math.min(highlight, Math.max(items.length - 1, 0));
  // The first search, or recent chats or documents: nothing to show yet,
  // so rows hold the space.
  const loading = items.length === 0 && (text ? !shown : !!recentKind && !recentNodes);
  // A filter that leaves nothing says so, rather than showing an empty box.
  const filteredOut =
    filter !== "all" && !loading && items.length === 0 && (!text || !!shown);

  const changeFilter = (next: PaletteFilter) => {
    setFilter(next);
    moveTo(0);
  };
  const stepFilter = (direction: 1 | -1) => {
    const i = PALETTE_FILTERS.findIndex((f) => f.id === filter);
    const next =
      PALETTE_FILTERS[
        (i + direction + PALETTE_FILTERS.length) % PALETTE_FILTERS.length
      ];
    changeFilter(next.id);
  };
  // Commands match what's typed now; search results, the query they came back for.
  const typedTerms = words(text);
  const resultTerms = words(shown?.query ?? text);

  const pick = (item: PaletteItem) => {
    pickedRef.current = true;
    setCommandPaletteOpen(false);
    switch (item.kind) {
      case "command":
        if (item.command.confirm) setConfirming(item.command);
        else item.command.run();
        return;
      case "node":
        return router.push(routes.reveal(item.node.projectId, item.node._id));
      case "project":
        return router.push(routes.project(item.project._id));
      case "start-chat":
        return router.push(
          `${routes.newProject}?name=${encodeURIComponent(item.text)}`,
        );
    }
  };

  // Keeps the highlighted row in view as the arrows move it, scrolling the list only.
  const moveTo = (index: number) => {
    setHighlight(index);
    requestAnimationFrame(() => {
      const list = listRef.current;
      const row = list?.querySelector<HTMLElement>(`[id="${listId}-${index}"]`);
      if (!list || !row) return;
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
      else if (
        row.offsetTop + row.offsetHeight >
        list.scrollTop + list.clientHeight
      ) {
        list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
      }
    });
  };

  return (
    <>
      <Dialog.Root open={open} onOpenChange={setCommandPaletteOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/5 transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
          <Dialog.Popup
            ref={popupRef}
            initialFocus={inputRef}
            finalFocus={() => {
              const restore = !pickedRef.current;
              pickedRef.current = false;
              return restore;
            }}
            aria-label="Commands and search"
            // Sized to what's inside, so its height can animate as results change.
            style={{ height: contentHeight }}
            className="corner-squircle fixed top-[18vh] left-1/2 z-50 w-[calc(100vw-32px)] max-w-160 -translate-x-1/2 overflow-hidden rounded-4xl bg-surface-modal shadow-large outline-none transition-[height,opacity,scale] duration-200 ease-out data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-opacity"
          >
            {/* One left edge, 18px in, for the search icon, the pills, the
                group labels and the row icons; titles line up with the
                search text after them. */}
            <div ref={contentRef} className="flex max-h-[52vh] flex-col">
              <div className="flex shrink-0 flex-col gap-4 border-b border-border-default/50 px-4.5 pt-3.5 pb-3">
                <div className="flex items-center gap-2.5">
                  <Search className="size-4 shrink-0 text-fg-tertiary" />
                  <input
                    ref={inputRef}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      moveTo(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        moveTo(Math.min(current + 1, items.length - 1));
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        moveTo(Math.max(current - 1, 0));
                      } else if (
                        (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
                        // With a modifier, the arrows still move or select in the text.
                        !e.shiftKey &&
                        !e.altKey &&
                        !e.metaKey &&
                        !e.ctrlKey
                      ) {
                        e.preventDefault();
                        stepFilter(e.key === "ArrowRight" ? 1 : -1);
                      } else if (e.key === "Enter" && items[current]) {
                        e.preventDefault();
                        pick(items[current]);
                      }
                    }}
                    placeholder="Type a command or search…"
                    role="combobox"
                    aria-expanded
                    aria-controls={listId}
                    aria-activedescendant={
                      items[current] ? `${listId}-${current}` : undefined
                    }
                    className="min-w-0 flex-1 bg-transparent text-body-sm text-fg-primary outline-none placeholder:text-fg-tertiary"
                  />
                </div>

                <div
                  role="radiogroup"
                  aria-label="Show"
                  className="flex items-center"
                >
                  {PALETTE_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="radio"
                      aria-checked={filter === f.id}
                      // ←/→ from the search field; out of the Tab order, and a
                      // click leaves the focus in the field.
                      tabIndex={-1}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => changeFilter(f.id)}
                      className={cn(
                        "h-6 cursor-pointer rounded-lg px-2.5 text-caption-lg font-medium text-fg-tertiary outline-none transition-colors",
                        filter === f.id ? "bg-component shadow-border" : "hover:bg-transparent-hover",
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <RenderIf condition={loading}>
                <LoadingRows />
              </RenderIf>

              <RenderIf condition={filteredOut}>
                <p className="px-4.5 py-4 text-body-sm text-fg-tertiary">
                  Nothing under{" "}
                  {PALETTE_FILTERS.find((f) => f.id === filter)?.label}.
                </p>
              </RenderIf>

              <ul
                ref={listRef}
                id={listId}
                role="listbox"
                aria-label="Results"
                className="relative flex min-h-0 flex-col overflow-y-auto overscroll-contain p-1.5 [scrollbar-gutter:stable] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-foreground/12 [&::-webkit-scrollbar-track]:bg-transparent supports-[-moz-appearance:none]:[scrollbar-color:color-mix(in_oklab,var(--color-foreground)_12%,transparent)_transparent] supports-[-moz-appearance:none]:[scrollbar-width:thin]"
              >
                {groups.map((group, g) => (
                  <li
                    key={group.label}
                    role="presentation"
                    className="flex flex-col"
                  >
                    <p className="px-3 pt-2.5 pb-1.5 text-caption-lg text-fg-tertiary">
                      {group.label}
                    </p>
                    <ul
                      role="group"
                      aria-label={group.label}
                      className="flex flex-col"
                    >
                      {group.items.map((item, n) => {
                        const i = starts[g] + n;
                        return (
                          <PaletteRow
                            key={item.key}
                            id={`${listId}-${i}`}
                            item={item}
                            terms={
                              item.kind === "command" ? typedTerms : resultTerms
                            }
                            active={i === current}
                            onHover={() => i !== current && setHighlight(i)}
                            onPick={() => pick(item)}
                          />
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>

              <footer className="flex h-10 shrink-0 items-center gap-4 border-t border-border-default/50 px-4.5 text-caption-lg text-fg-tertiary">
                <Hint keys={[<ArrowUpIcon key="up" />, <ArrowDownIcon key="down" />]}>Move</Hint>
                <Hint keys={[<ArrowLeftIcon key="left" />, <ArrowRightIcon key="right" />]}>Filter</Hint>
                <Hint keys={[<ReturnIcon key="return" />]}>Open</Hint>
                <Hint keys={["Esc"]}>Close</Hint>
              </footer>
            </div>
          </Dialog.Popup>
          <PalettePreview item={items[current]} rowId={`${listId}-${current}`} popupRef={popupRef} listRef={listRef} />
        </Dialog.Portal>
      </Dialog.Root>

      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(next) => !next && setConfirming(null)}
        title={confirming?.confirm?.title ?? ""}
        description={confirming?.confirm?.description}
        confirmLabel={confirming?.confirm?.action}
        variant="destructive"
        onConfirm={() => {
          confirming?.run();
          setConfirming(null);
        }}
      />
    </>
  );
}

/** A footer hint: what the keys do. */
function Hint({
  keys,
  children,
}: {
  /** Each key: a word, or an icon. */
  keys: React.ReactNode[];
  children: React.ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5">
      {children}
      <span className="flex items-center gap-0.5 [&_svg]:size-3">
        {keys.map((key, i) => (
          <Kbd key={i}>{key}</Kbd>
        ))}
      </span>
    </span>
  );
}

function words(text: string): string[] {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Stand-ins for result rows while the first search loads. */
function LoadingRows() {
  return (
    <div aria-hidden className="flex flex-col p-1.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-start gap-2.5 px-3 py-2">
          <Skeleton className="mt-0.5 size-4 shrink-0 rounded bg-component-hover" />
          <div className="flex flex-1 flex-col gap-1.5 pt-1">
            <Skeleton className="h-3 w-40 rounded bg-component-hover" />
            <Skeleton className="h-2.5 w-3/4 rounded bg-component-hover" />
          </div>
        </div>
      ))}
    </div>
  );
}
