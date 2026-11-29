"use client";

import { useEffect } from "react";

/**
 * The canvas's one-key shortcuts: C adds a chat, D a document, Enter
 * focuses the selected node, ? shows the shortcut list. Only while you're
 * on the canvas itself (nothing focused, or a card or the pane): not while
 * typing, and not with a modifier held.
 */
export function useCanvasKeys({
  enabled,
  onNewChat,
  onNewDocument,
  onFocusSelected,
  onToggleHelp,
}: {
  enabled: boolean;
  onNewChat: () => void;
  onNewDocument: () => void;
  /** Focuses the selected node. Undefined when there isn't exactly one. */
  onFocusSelected?: () => void;
  onToggleHelp: () => void;
}) {
  // A browser key listener: synchronizing with something outside React.
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !onCanvas()) return;
      if (e.key === "?") {
        e.preventDefault();
        onToggleHelp();
      } else if (e.shiftKey) {
        return;
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        onNewChat();
      } else if (e.key === "d" || e.key === "D") {
        e.preventDefault();
        onNewDocument();
      } else if (e.key === "Enter" && onFocusSelected) {
        // A focused button in a card (its menu) keeps Enter for itself.
        if (document.activeElement?.tagName === "BUTTON") return;
        e.preventDefault();
        onFocusSelected();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, onNewChat, onNewDocument, onFocusSelected, onToggleHelp]);
}

/** Whether the keyboard is on the canvas: nothing focused, or the pane or a card, and not a text field. */
function onCanvas(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return true;
  if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return false;
  return !!el.closest(".react-flow__pane, .react-flow__node, .react-flow__renderer");
}
