"use client";

import { useEffect } from "react";

/** What the canvas's keys do. An undefined action's key does nothing (and stays the browser's). */
export type CanvasKeyActions = {
  /** C */
  onNewChat: () => void;
  /** D */
  onNewDocument: () => void;
  /** Enter: the selected node, full screen. */
  onFocusSelected?: () => void;
  /** Delete or Backspace: what's selected. */
  onDelete?: () => void;
  /** L */
  onTidy: () => void;
  /** ⌘G */
  onGroup?: () => void;
  /** ⇧⌘G */
  onUngroup?: () => void;
  /** ⌘Z */
  onUndo: () => void;
  /** ⇧⌘Z */
  onRedo: () => void;
  /** ? */
  onToggleHelp: () => void;
};

/**
 * The canvas's keys (listed in lib/shortcuts' Canvas group). Only while
 * you're on the canvas itself (nothing focused, or a card or the pane),
 * never while typing: text has its own undo and its own Backspace.
 */
export function useCanvasKeys(enabled: boolean, actions: CanvasKeyActions) {
  // A browser key listener: synchronizing with something outside React.
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      // Already handled, like Enter saving a title: by the time it gets
      // here the field may have closed, so it'd look like a canvas key.
      if (e.defaultPrevented || e.altKey || !onCanvas()) return;
      const run = (action: (() => void) | undefined) => {
        if (!action) return;
        e.preventDefault();
        action();
      };
      if (e.metaKey || e.ctrlKey) {
        if (e.code === "KeyG") run(e.shiftKey ? actions.onUngroup : actions.onGroup);
        else if (e.code === "KeyZ") run(e.shiftKey ? actions.onRedo : actions.onUndo);
        return;
      }
      if (e.repeat) return;
      // A focused button in a card (its menu) keeps Enter and Space for itself.
      const onButton = document.activeElement?.tagName === "BUTTON";
      if (e.key === "?") run(actions.onToggleHelp);
      else if (e.shiftKey) return;
      else if (e.key === "c" || e.key === "C") run(actions.onNewChat);
      else if (e.key === "d" || e.key === "D") run(actions.onNewDocument);
      else if (e.key === "l" || e.key === "L") run(actions.onTidy);
      else if (e.key === "Delete" || e.key === "Backspace") run(actions.onDelete);
      else if (e.key === "Enter" && !onButton) run(actions.onFocusSelected);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, actions]);
}

/** Whether the keyboard is on the canvas: nothing focused, or the pane or a card, and not a text field. */
function onCanvas(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return true;
  if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return false;
  return !!el.closest(".react-flow__pane, .react-flow__node, .react-flow__renderer");
}
