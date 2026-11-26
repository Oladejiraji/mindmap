/*
 * Every keyboard shortcut, in one place: the Hotkeys page lists them, the
 * canvas shows its own, and the command palette shows each command's by
 * `id`, so a combo is only ever written here.
 */

export type Shortcut = {
  /** For looking a shortcut up from elsewhere (the command palette). */
  id: string;
  combo: readonly string[];
  label: string;
  hint: string;
};

export type ShortcutGroup = {
  group: string;
  shortcuts: readonly Shortcut[];
};

export const SHORTCUTS = [
  {
    group: "App",
    shortcuts: [
      {
        id: "toggle-sidebar",
        combo: ["⌘", "B"],
        label: "Sidebar",
        hint: "Show or hide the sidebar.",
      },
      {
        id: "search",
        combo: ["⌘", "K"],
        label: "Commands and search",
        hint: "Run an action for where you are, or find a node or project.",
      },
    ],
  },
  {
    group: "Tabs",
    shortcuts: [
      { id: "go-to-tab", combo: ["⌥", "1–8"], label: "Go to tab", hint: "Go to the tab at that position." },
      { id: "last-tab", combo: ["⌥", "9"], label: "Last tab", hint: "Go to the last tab." },
      { id: "step-tab", combo: ["⌥", "[", "]"], label: "Previous / next tab", hint: "Move one tab left or right." },
      { id: "new-project", combo: ["⌥", "T"], label: "New project", hint: "Open a new project tab." },
      { id: "close-tab", combo: ["⌥", "W"], label: "Close tab", hint: "Close the tab you're on (not pinned tabs)." },
      { id: "reopen-tab", combo: ["⌥", "⇧", "T"], label: "Reopen closed tab", hint: "Bring back the last tab you closed." },
      { id: "search-tabs", combo: ["⌥", "K"], label: "Search tabs", hint: "Find an open tab by name." },
      { id: "move-between-tabs", combo: ["←", "→"], label: "Move between tabs", hint: "With a tab focused. Home and End jump to the ends." },
      { id: "rename-tab", combo: ["F2"], label: "Rename tab", hint: "With a tab focused, rename its project." },
      { id: "close-focused-tab", combo: ["Delete"], label: "Close focused tab", hint: "With a tab focused, close it." },
    ],
  },
  {
    group: "Canvas",
    shortcuts: [
      {
        id: "add-branch",
        combo: ["Tab"],
        label: "Add branch",
        hint: "Add a branch to the selected node (or the root).",
      },
      {
        id: "add-sibling",
        combo: ["↵"],
        label: "Add sibling",
        hint: "Add a sibling next to the selected node.",
      },
      {
        id: "toggle-panel",
        combo: ["Space"],
        label: "Open in panel",
        hint: "Open the selected node in the side panel, or close it.",
      },
      {
        id: "tidy",
        combo: ["L"],
        label: "Tidy up",
        hint: "Lay the map out neatly. Undo from the toast.",
      },
      {
        id: "zoom",
        combo: ["+", "−"],
        label: "Zoom",
        hint: "Zoom in or out, or pinch and ⌘-scroll.",
      },
      {
        id: "canvas-shortcuts",
        combo: ["?"],
        label: "Shortcuts",
        hint: "Show or hide the canvas shortcut list.",
      },
      {
        id: "close-panel",
        combo: ["Esc"],
        label: "Close panel",
        hint: "Close the node side panel.",
      },
    ],
  },
  {
    group: "Chat",
    shortcuts: [
      { id: "send", combo: ["↵"], label: "Send", hint: "Send the message." },
      {
        id: "new-line",
        combo: ["⇧", "↵"],
        label: "New line",
        hint: "Start a new line without sending.",
      },
    ],
  },
  {
    group: "Search",
    shortcuts: [
      {
        id: "search-move",
        combo: ["↑", "↓"],
        label: "Move",
        hint: "Move through results.",
      },
      {
        id: "search-open",
        combo: ["↵"],
        label: "Open",
        hint: "Open the highlighted result.",
      },
    ],
  },
] as const satisfies readonly ShortcutGroup[];

export type ShortcutId = (typeof SHORTCUTS)[number]["shortcuts"][number]["id"];

export function getShortcutGroup(group: string): readonly Shortcut[] {
  return SHORTCUTS.find((g) => g.group === group)?.shortcuts ?? [];
}

/** A shortcut's keys, by id. */
export function shortcutCombo(id: ShortcutId): readonly string[] {
  for (const group of SHORTCUTS as readonly ShortcutGroup[]) {
    const shortcut = group.shortcuts.find((s) => s.id === id);
    if (shortcut) return shortcut.combo;
  }
  return [];
}
