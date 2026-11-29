/*
 * Every keyboard shortcut, in one place: the Hotkeys page lists them, the
 * canvas shows its own, and the command palette shows each command's by
 * `id`, so a combo is only ever written here.
 */

export type Shortcut = {
  /** For looking a shortcut up from elsewhere (the command palette). */
  id: string;
  combo: readonly string[];
  /** Pressed one after the other ("G then H"), not together. */
  sequence?: boolean;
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
    group: "Navigation",
    // Run through the palette's commands (use-sequence-shortcuts), so each
    // works only where its command is offered.
    shortcuts: [
      {
        id: "go-home",
        combo: ["G", "H"],
        sequence: true,
        label: "Home",
        hint: "Go to Home.",
      },
      {
        id: "go-get-started",
        combo: ["G", "G"],
        sequence: true,
        label: "Get started",
        hint: "Go to the guide.",
      },
      {
        id: "go-account",
        combo: ["G", "A"],
        sequence: true,
        label: "Account",
        hint: "Go to Account settings.",
      },
      {
        id: "go-preferences",
        combo: ["G", "P"],
        sequence: true,
        label: "Preferences",
        hint: "Go to Preferences.",
      },
      {
        id: "go-hotkeys",
        combo: ["G", "K"],
        sequence: true,
        label: "Hotkeys",
        hint: "Go to this list.",
      },
      {
        id: "go-workspace",
        combo: ["G", "W"],
        sequence: true,
        label: "Workspace",
        hint: "Go to Workspace settings.",
      },
      {
        id: "go-teams",
        combo: ["G", "T"],
        sequence: true,
        label: "Teams",
        hint: "Go to Teams settings.",
      },
    ],
  },
  {
    group: "Tabs",
    shortcuts: [
      {
        id: "go-to-tab",
        combo: ["⌥", "1–8"],
        label: "Go to tab",
        hint: "Go to the tab at that position.",
      },
      {
        id: "last-tab",
        combo: ["⌥", "9"],
        label: "Last tab",
        hint: "Go to the last tab.",
      },
      {
        id: "step-tab",
        combo: ["⌥", "[", "]"],
        label: "Previous / next tab",
        hint: "Move one tab left or right.",
      },
      {
        id: "new-project",
        combo: ["⌥", "T"],
        label: "New project",
        hint: "Open a new project tab.",
      },
      {
        id: "close-tab",
        combo: ["⌥", "W"],
        label: "Close tab",
        hint: "Close the tab you're on (not pinned tabs).",
      },
      {
        id: "reopen-tab",
        combo: ["⌥", "⇧", "T"],
        label: "Reopen closed tab",
        hint: "Bring back the last tab you closed.",
      },
      {
        id: "search-tabs",
        combo: ["⌥", "K"],
        label: "Search tabs",
        hint: "Find an open tab by name.",
      },
      {
        id: "move-between-tabs",
        combo: ["←", "→"],
        label: "Move between tabs",
        hint: "With a tab focused. Home and End jump to the ends.",
      },
      {
        id: "rename-tab",
        combo: ["F2"],
        label: "Rename tab",
        hint: "With a tab focused, rename its project.",
      },
      {
        id: "close-focused-tab",
        combo: ["Delete"],
        label: "Close focused tab",
        hint: "With a tab focused, close it.",
      },
    ],
  },
  {
    group: "Canvas",
    shortcuts: [
      {
        id: "new-chat",
        combo: ["C"],
        label: "New chat",
        hint: "Add a chat where the pointer is. ⌘-click empty canvas does too.",
      },
      {
        id: "new-document",
        combo: ["D"],
        label: "New document",
        hint: "Add a document where the pointer is.",
      },
      {
        id: "delete-selection",
        combo: ["⌫"],
        label: "Delete",
        hint: "Delete the selected nodes and connections. Restore from the toast.",
      },
      {
        id: "undo",
        combo: ["⌘", "Z"],
        label: "Undo",
        hint: "Undo the last change on the canvas.",
      },
      {
        id: "redo",
        combo: ["⇧", "⌘", "Z"],
        label: "Redo",
        hint: "Do it again.",
      },
      {
        id: "tidy",
        combo: ["L"],
        label: "Tidy up",
        hint: "Lay the canvas out left to right, along its connections.",
      },
      {
        id: "group",
        combo: ["⌘", "G"],
        label: "Group",
        hint: "Group the selected nodes.",
      },
      {
        id: "ungroup",
        combo: ["⇧", "⌘", "G"],
        label: "Ungroup",
        hint: "Ungroup the selected group, keeping its nodes.",
      },
      {
        id: "focus-node",
        combo: ["↵"],
        label: "Focus",
        hint: "Show the selected node full screen.",
      },
      {
        id: "leave-focus",
        combo: ["Esc"],
        label: "Back to canvas",
        hint: "Leave the node in focus.",
      },
      {
        id: "canvas-shortcuts",
        combo: ["?"],
        label: "Shortcuts",
        hint: "Show or hide the canvas shortcut list.",
      },
      {
        id: "zoom",
        combo: ["+", "−"],
        label: "Zoom",
        hint: "Zoom in or out, or pinch and ⌘-scroll.",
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

const ALL: readonly Shortcut[] = (
  SHORTCUTS as readonly ShortcutGroup[]
).flatMap((g) => g.shortcuts);

/** A shortcut, by id. */
export function findShortcut(id: ShortcutId): Shortcut | undefined {
  return ALL.find((s) => s.id === id);
}

/** The shortcuts pressed one key after another. */
export const SEQUENCE_SHORTCUTS: readonly Shortcut[] = ALL.filter(
  (s) => s.sequence,
);
