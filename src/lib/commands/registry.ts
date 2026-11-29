"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { SCOPES, type Command, type CommandScope, type CommandSource } from "./types";

/*
 * Which commands exist right now, and whether the palette is open. A
 * component adds its commands with `useCommands` while it's mounted, so
 * each page and feature owns its own and the palette knows none of them.
 * Outside React, like edit-preview, since the palette and the components
 * adding commands sit in different parts of the tree.
 */

type State = {
  sources: ReadonlySet<CommandSource>;
  open: boolean;
};

let state: State = { sources: new Set(), open: false };
const serverState: State = state;
const listeners = new Set<() => void>();

function setState(next: State) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useRegistry() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

/**
 * Adds commands while the calling component is mounted. `getCommands` is
 * called each time the palette shows them, so it can read the component's
 * latest state, and return only the commands that apply right now.
 */
export function useCommands(scope: CommandScope, getCommands: () => readonly Command[]) {
  // The source is added once; it calls the latest getCommands through a ref.
  const latest = useRef(getCommands);
  useEffect(() => {
    latest.current = getCommands;
  });
  useEffect(() => {
    const source: CommandSource = { scope, getCommands: () => latest.current() };
    setState({ ...state, sources: new Set([...state.sources, source]) });
    return () => {
      const sources = new Set(state.sources);
      sources.delete(source);
      setState({ ...state, sources });
    };
  }, [scope]);
}

/** Every command available now, most specific scope first. */
export function collectCommands(sources: Iterable<CommandSource>): Command[] {
  const byScope = new Map<CommandScope, Command[]>(SCOPES.map((scope) => [scope, []]));
  for (const source of sources) byScope.get(source.scope)!.push(...source.getCommands());
  // The same command added twice (two copies of a component) is listed once.
  const seen = new Set<string>();
  return SCOPES.flatMap((scope) => byScope.get(scope)!).filter((command) => {
    if (seen.has(command.id)) return false;
    seen.add(command.id);
    return true;
  });
}

/** Every command available now, read outside React (by key listeners). */
export function currentCommands(): Command[] {
  return collectCommands(state.sources);
}

/** The palette's open state and the command sources, for the palette itself. */
export function useCommandPalette() {
  const { open, sources } = useRegistry();
  return { open, sources };
}

export function setCommandPaletteOpen(open: boolean) {
  if (state.open !== open) setState({ ...state, open });
}

export function openCommandPalette() {
  setCommandPaletteOpen(true);
}

export function toggleCommandPalette() {
  setCommandPaletteOpen(!state.open);
}
