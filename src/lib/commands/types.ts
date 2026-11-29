import type { ReactNode } from "react";
import type { ShortcutId } from "@/lib/shortcuts";

/**
 * Where a command applies, most specific first. The palette lists
 * commands in this order, so with nothing typed the ones for what you're
 * looking at come first.
 */
export const SCOPES = ["suggestion", "node", "node-chat", "canvas", "page", "global"] as const;
export type CommandScope = (typeof SCOPES)[number];

/** Which palette group a command is listed in. */
export type CommandGroup = "action" | "navigation";

/** Something the command palette can run. */
export type Command = {
  /** Unique across the app; also the row's key. */
  id: string;
  title: string;
  /** "navigation" for commands that take you somewhere; actions otherwise. */
  group?: CommandGroup;
  /** Other words it's found by: "export" finds Download. */
  keywords?: readonly string[];
  icon?: ReactNode;
  /** Its keyboard shortcut, shown on its row. */
  shortcut?: ShortcutId;
  /** Asked before running: for commands that can't be undone. */
  confirm?: { title: string; description: string; action: string };
  run: () => void;
};

/** Commands from one place in the app, read fresh each time the palette opens. */
export type CommandSource = {
  scope: CommandScope;
  getCommands: () => readonly Command[];
};
