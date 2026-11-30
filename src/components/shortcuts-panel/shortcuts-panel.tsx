"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { CloseIcon } from "@/components/icons/close-icon";
import { SHORTCUTS, type Shortcut } from "@/lib/shortcuts";
import { closeShortcutsPanel, toggleShortcutsPanel, useShortcutsPanelOpen } from "@/lib/shortcuts-panel";
import { ShortcutKeys } from "@/components/ui/shortcut-keys";
import { RenderIf } from "@/components/shared/render-if";

/*
 * Every shortcut in the app, in a panel down the right side that you can
 * search: keys, mouse gestures and the editor's markdown. Opens from ⌘/,
 * the palette and the canvas's hint popup; Esc or × closes it. Not modal:
 * the page stays usable beside it. Read from lib/shortcuts, like the
 * Hotkeys page.
 */
export function ShortcutsPanel() {
  const open = useShortcutsPanelOpen();

  // ⌘/ from anywhere, typing included, like ⌘K.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      toggleShortcutsPanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!open) return null;
  return <Panel />;
}

function Panel() {
  const [query, setQuery] = useState("");

  // Esc closes it, before anything else takes the key (a canvas, a dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closeShortcutsPanel();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, []);

  const groups = filterShortcuts(query);

  return (
    <aside
      aria-label="Keyboard shortcuts"
      className="corner-squircle fixed top-2 right-2 bottom-2 z-50 flex w-[min(380px,calc(100vw-16px))] flex-col overflow-hidden rounded-4xl bg-surface-modal shadow-large motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-4"
    >
      <div className="flex shrink-0 items-center justify-between pt-4 pr-3 pb-3 pl-5">
        <h2 className="text-body-base font-medium text-fg-primary">Keyboard shortcuts</h2>
        <button
          type="button"
          onClick={closeShortcutsPanel}
          aria-label="Close shortcuts"
          className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-fg-tertiary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <CloseIcon className="size-3.5" />
        </button>
      </div>

      <div className="shrink-0 px-4 pb-2">
        <label className="flex h-9 items-center gap-2 rounded-xl bg-component px-3 shadow-border focus-within:ring-2 focus-within:ring-ring/40">
          <Search className="size-4 shrink-0 text-fg-tertiary" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search shortcuts"
            aria-label="Search shortcuts"
            className="min-w-0 flex-1 bg-transparent text-body-sm text-fg-primary outline-none placeholder:text-fg-tertiary"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
        <RenderIf condition={groups.length === 0}>
          <p className="px-1 py-6 text-body-sm text-fg-tertiary">No shortcuts match “{query.trim()}”.</p>
        </RenderIf>
        {groups.map((group) => (
          <section key={group.group} className="flex flex-col pt-4">
            <h3 className="px-1 pb-1.5 text-caption-lg font-medium text-fg-tertiary">{group.group}</h3>
            <ul className="flex flex-col">
              {group.shortcuts.map((s) => (
                <li key={s.id} title={s.hint} className="flex min-h-9 items-center justify-between gap-4 px-1 py-1">
                  <span className="min-w-0 truncate text-body-sm text-fg-primary">{s.label}</span>
                  <span className="shrink-0">
                    <ShortcutKeys shortcut={s} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

/** The groups and shortcuts whose group, label, hint or keys have every typed word. */
function filterShortcuts(query: string): { group: string; shortcuts: readonly Shortcut[] }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = SHORTCUTS as readonly { group: string; shortcuts: readonly Shortcut[] }[];
  if (words.length === 0) return [...groups];
  return groups
    .map((g) => ({
      group: g.group,
      shortcuts: g.shortcuts.filter((s) => {
        const text = [g.group, s.label, s.hint, ...s.combo].join(" ").toLowerCase();
        return words.every((w) => text.includes(w));
      }),
    }))
    .filter((g) => g.shortcuts.length > 0);
}
