"use client";

import { motion, MotionConfig } from "motion/react";
import { Keyboard } from "lucide-react";
import { CloseIcon } from "@/components/icons/close-icon";
import { canvasHints, canvasShortcuts, type CanvasSelection } from "@/lib/canvas-hints";
import { findShortcut } from "@/lib/shortcuts";
import { openShortcutsPanel } from "@/lib/shortcuts-panel";
import { useCanvasHints } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { ShortcutKeys } from "@/components/ui/shortcut-keys";
import { Tip } from "@/components/ui/tooltip";
import { RenderIf } from "@/components/shared/render-if";

/*
 * Canvas hints, bottom centre: a pill with a few things you can do with
 * what's selected, and above it, from the pill's keyboard button or "?",
 * a short list of the selection's shortcuts (lib/canvas-hints). Every
 * shortcut in the app is in the side panel (shortcuts-panel), linked from
 * the list. Dismissing the pill is a preference (Canvas shortcut hints); a
 * small keyboard button stays to bring it back. The keys themselves are
 * in use-canvas-keys.
 */

export function CanvasShortcuts({
  selection,
  expanded,
  onExpandedChange,
}: {
  selection: CanvasSelection;
  /** Whether the list above the pill is open. */
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
}) {
  const [visible, setVisible] = useCanvasHints();

  if (!visible) {
    return (
      <Tip label={<>Shortcuts <span className="text-white/50">?</span></>} side="top">
        <button
          type="button"
          onClick={() => setVisible(true)}
          aria-label="Show canvas hints"
          className="absolute bottom-4 left-1/2 z-10 flex size-8 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full bg-surface-container text-fg-tertiary shadow-default outline-none transition-colors hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Keyboard className="size-4" />
        </button>
      </Tip>
    );
  }

  return (
    <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2">
      <RenderIf condition={expanded}>
        <SelectionShortcuts
          selection={selection}
          onShowAll={() => {
            onExpandedChange(false);
            openShortcutsPanel();
          }}
        />
      </RenderIf>
      <HintPill
        selection={selection}
        expanded={expanded}
        onToggle={() => onExpandedChange(!expanded)}
        onHide={() => {
          onExpandedChange(false);
          setVisible(false);
        }}
      />
    </div>
  );
}

/** The short list above the pill: the selection's shortcuts, then a link to every one. */
function SelectionShortcuts({ selection, onShowAll }: { selection: CanvasSelection; onShowAll: () => void }) {
  const { title, rows } = canvasShortcuts(selection);
  const all = findShortcut("all-shortcuts");

  return (
    <div
      role="dialog"
      aria-label={`${title} shortcuts`}
      className="corner-squircle w-80 overflow-hidden rounded-3xl bg-surface-modal shadow-large motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1"
    >
      <p className="px-4 pt-3 pb-1 text-caption-lg font-medium text-fg-tertiary">{title}</p>
      <ul className="flex flex-col px-4 pb-2">
        {rows.map((row) => {
          const shortcut = findShortcut(row.shortcut);
          if (!shortcut) return null;
          return (
            <li key={row.shortcut} title={shortcut.hint} className="flex min-h-8 items-center justify-between gap-4">
              <span className="truncate text-body-sm text-fg-primary">{row.label ?? shortcut.label}</span>
              <span className="shrink-0">
                <ShortcutKeys shortcut={shortcut} />
              </span>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={onShowAll}
        className="flex h-10 w-full cursor-pointer items-center justify-between border-t border-border-default/50 px-4 text-body-sm text-fg-secondary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:bg-transparent-hover"
      >
        All shortcuts
        <RenderIf condition={!!all}>{all && <ShortcutKeys shortcut={all} />}</RenderIf>
      </button>
    </div>
  );
}

/** The pill: the selection's hints, then the list button and ×. */
function HintPill({
  selection,
  expanded,
  onToggle,
  onHide,
}: {
  selection: CanvasSelection;
  expanded: boolean;
  onToggle: () => void;
  onHide: () => void;
}) {
  const hints = canvasHints(selection);
  // A new set of hints fades in; the pill eases to its width.
  const key = JSON.stringify(selection);

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        layout
        transition={{ type: "spring", duration: 0.3, bounce: 0 }}
        style={{ borderRadius: 999 }}
        className="flex h-10 items-center gap-3 bg-surface-container pr-1.5 pl-4 whitespace-nowrap text-body-sm text-fg-secondary shadow-default inset-ring-[0.5px] inset-ring-border-default"
      >
        <motion.span
          key={key}
          layout="position"
          initial={{ opacity: 0, filter: "blur(2px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="flex items-center gap-3"
        >
          {hints.map((hint) => {
            const shortcut = hint.shortcut && findShortcut(hint.shortcut);
            return (
              <span key={hint.label} className="flex items-center gap-1.5">
                <RenderIf condition={!!shortcut}>{shortcut && <ShortcutKeys shortcut={shortcut} />}</RenderIf>
                {hint.label}
              </span>
            );
          })}
        </motion.span>
        <motion.span layout="position" className="flex items-center gap-0.5">
          <Tip label={<>Shortcuts <span className="text-white/50">?</span></>} side="top">
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-label="Shortcuts for the selection"
              className={cn(
                "flex size-7 cursor-pointer items-center justify-center rounded-full outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50",
                expanded && "bg-transparent-hover text-fg-primary",
              )}
            >
              <Keyboard className="size-4" />
            </button>
          </Tip>
          <button
            type="button"
            onClick={onHide}
            aria-label="Hide hints"
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-fg-tertiary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <CloseIcon className="size-3.5" />
          </button>
        </motion.span>
      </motion.div>
    </MotionConfig>
  );
}
