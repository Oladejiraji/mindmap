/*
 * Every keyboard shortcut, in one place: the Hotkeys page lists them, the
 * canvas shows its own, and the command palette shows each command's by
 * `id`, so a combo is only ever written here.
 */

export type Shortcut = {
  /** For looking a shortcut up from elsewhere (the command palette). */
  id: string;
  combo: readonly string[];
  /** Pressed one after the other ("G then H"), not together. Run as a global sequence. */
  sequence?: boolean;
  /** Typed in a document, one after the other ("# then Space"): markdown, not a key press. */
  typed?: boolean;
  /** Done with the mouse; `combo` holds its one name ("Drag a handle"). */
  gesture?: boolean;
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
      {
        id: "all-shortcuts",
        combo: ["⌘", "/"],
        label: "Keyboard shortcuts",
        hint: "Show every shortcut, in a panel you can search.",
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
        id: "go-connections",
        combo: ["G", "C"],
        sequence: true,
        label: "Connections",
        hint: "Go to Connections settings.",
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
        label: "Shortcuts for the selection",
        hint: "Show or hide what you can do with what's selected.",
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
    group: "Mouse",
    shortcuts: [
      { id: "drag-handle", combo: ["Drag a handle"], gesture: true, label: "Connect", hint: "Connect it to another node, or drop it on empty canvas for a new chat." },
      { id: "drag-corner", combo: ["Drag a corner"], gesture: true, label: "Resize", hint: "Resize the selected node." },
      { id: "double-click", combo: ["Double-click"], gesture: true, label: "Rename", hint: "Rename a node." },
      { id: "shift-click", combo: ["Shift-click"], gesture: true, label: "Select several", hint: "Add a node to the selection, or take it out." },
      { id: "shift-drag", combo: ["Shift-drag"], gesture: true, label: "Select in a box", hint: "Draw a box on empty canvas to select what's in it." },
      { id: "right-click", combo: ["Right-click"], gesture: true, label: "Canvas menu", hint: "Add a node, an image or a PDF where you clicked, tidy up or zoom to fit." },
      { id: "drop-file", combo: ["Drop a file"], gesture: true, label: "Add files", hint: "Drop or paste markdown files, images or PDFs on the canvas to add them." },
      { id: "cmd-click", combo: ["⌘-click"], gesture: true, label: "Quick chat", hint: "⌘-click empty canvas for a new chat there." },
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
    group: "Editor",
    // Tiptap's markdown input rules and marks (StarterKit, task lists).
    shortcuts: [
      { id: "md-heading-1", combo: ["#", "Space"], typed: true, label: "Heading 1", hint: "Start a line with # and a space." },
      { id: "md-heading-2", combo: ["##", "Space"], typed: true, label: "Heading 2", hint: "Start a line with ## and a space." },
      { id: "md-heading-3", combo: ["###", "Space"], typed: true, label: "Heading 3", hint: "Start a line with ### and a space." },
      { id: "md-bullets", combo: ["-", "Space"], typed: true, label: "Bulleted list", hint: "Start a line with - and a space." },
      { id: "md-numbers", combo: ["1.", "Space"], typed: true, label: "Numbered list", hint: "Start a line with 1. and a space." },
      { id: "md-tasks", combo: ["[ ]", "Space"], typed: true, label: "Checklist", hint: "Start a line with [ ] and a space." },
      { id: "md-quote", combo: [">", "Space"], typed: true, label: "Quote", hint: "Start a line with > and a space." },
      { id: "md-code-block", combo: ["```", "Space"], typed: true, label: "Code block", hint: "Start a line with three backticks and a space." },
      { id: "md-divider", combo: ["---"], typed: true, label: "Divider", hint: "Type three dashes on their own line." },
      { id: "md-bold", combo: ["⌘", "B"], label: "Bold", hint: "Or wrap text in **two asterisks**." },
      { id: "md-italic", combo: ["⌘", "I"], label: "Italic", hint: "Or wrap text in *one asterisk*." },
      { id: "md-code", combo: ["⌘", "E"], label: "Inline code", hint: "Or wrap text in `backticks`." },
      { id: "md-strike", combo: ["⌘", "⇧", "S"], label: "Strikethrough", hint: "Or wrap text in ~~two tildes~~." },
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
