"use client";

import { useEffect } from "react";
import { currentCommands } from "@/lib/commands/registry";
import { stepSequence, type SequencePending } from "@/lib/shortcut-sequence";
import { SEQUENCE_SHORTCUTS } from "@/lib/shortcuts";

/*
 * "G then H" and the rest: runs the palette command that has the sequence
 * as its shortcut, so a sequence works only where its command is offered
 * (G then C only with a panel open). Not while typing, and not with ⌘, ⌥,
 * Ctrl or ⇧ held.
 */
export function useSequenceShortcuts() {
  useEffect(() => {
    let pending: SequencePending | null = null;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat || e.key.length !== 1 || isTyping(e.target)) {
        pending = null;
        return;
      }
      const step = stepSequence(SEQUENCE_SHORTCUTS, pending, e.key, e.timeStamp);
      pending = step.pending;
      if (!step.matched) return;
      // Commands that ask first need the palette's dialog; none of these do.
      const command = currentCommands().find((c) => c.shortcut === step.matched && !c.confirm);
      if (!command) return;
      // Keeps the second key from the canvas's own one-key shortcuts.
      e.preventDefault();
      e.stopPropagation();
      command.run();
    };
    // Capture, so it's seen before anything else handles the key.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
