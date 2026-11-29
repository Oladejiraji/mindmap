"use client";

import { useSyncExternalStore } from "react";

/*
 * Whether the keyboard shortcuts panel is open. Outside React, since it's
 * opened from far apart (the canvas's hint popup, the palette, ⌘/) and
 * drawn once, at the app's root.
 */

let open = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  open = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useShortcutsPanelOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );
}

export const openShortcutsPanel = () => set(true);
export const closeShortcutsPanel = () => set(false);
export const toggleShortcutsPanel = () => set(!open);
