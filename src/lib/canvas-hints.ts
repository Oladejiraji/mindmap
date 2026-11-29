import type { ShortcutId } from "@/lib/shortcuts";

/*
 * The canvas's hint pill: a few things you can do with what's selected,
 * not every shortcut (the side panel has those). Pure, so each selection's
 * hints are tested without a canvas.
 */

/** What's selected on the canvas, as far as the hints care. */
export type CanvasSelection =
  | { kind: "none" }
  | { kind: "chat"; suggestion: boolean }
  | { kind: "document" }
  | { kind: "group" }
  | { kind: "nodes" }
  | { kind: "connections"; count: number };

/** A hint: its key (looked up in lib/shortcuts) and what it does, or just words for a mouse gesture. */
export type CanvasHint = { shortcut?: ShortcutId; label: string };

type NodeLike = { _id: string; data: { type: string } };

export function canvasSelection({
  nodes,
  connections,
  suggestionNodeIds,
}: {
  /** The selected nodes. */
  nodes: readonly NodeLike[];
  /** How many connections are selected. */
  connections: number;
  /** Chats with suggested changes waiting. */
  suggestionNodeIds: ReadonlySet<string>;
}): CanvasSelection {
  if (nodes.length > 1) return { kind: "nodes" };
  const [node] = nodes;
  if (!node) return connections > 0 ? { kind: "connections", count: connections } : { kind: "none" };
  switch (node.data.type) {
    case "chat":
      return { kind: "chat", suggestion: suggestionNodeIds.has(node._id) };
    case "document":
      return { kind: "document" };
    default:
      return { kind: "group" };
  }
}

export function canvasHints(selection: CanvasSelection): CanvasHint[] {
  switch (selection.kind) {
    case "none":
      return [
        { shortcut: "new-chat", label: "Chat" },
        { shortcut: "new-document", label: "Document" },
        { shortcut: "tidy", label: "Tidy up" },
      ];
    case "chat":
      return selection.suggestion
        ? [{ label: "Changes suggested: review them in the chat" }, { shortcut: "focus-node", label: "Open" }]
        : [
            { shortcut: "focus-node", label: "Open" },
            { label: "Drag its handle to connect" },
            { shortcut: "delete-selection", label: "Delete" },
          ];
    case "document":
      return [
        { shortcut: "focus-node", label: "Edit" },
        // Documents only connect out, into chats: not something you'd guess.
        { label: "Drag its handle into a chat to give it context" },
        { shortcut: "delete-selection", label: "Delete" },
      ];
    case "group":
      return [
        { shortcut: "ungroup", label: "Ungroup" },
        { shortcut: "delete-selection", label: "Delete" },
      ];
    case "nodes":
      return [
        { shortcut: "group", label: "Group" },
        { shortcut: "delete-selection", label: "Delete" },
      ];
    case "connections":
      return [{ shortcut: "delete-selection", label: selection.count === 1 ? "Delete connection" : "Delete connections" }];
  }
}

/** A row of the popup: a shortcut, with what it does here when that says more than its own label. */
export type CanvasShortcutRow = { shortcut: ShortcutId; label?: string };

/**
 * The popup above the pill: the shortcuts for what's selected, the pill's
 * and the few that didn't fit, never every shortcut (the side panel has
 * those).
 */
export function canvasShortcuts(selection: CanvasSelection): { title: string; rows: CanvasShortcutRow[] } {
  switch (selection.kind) {
    case "none":
      return {
        title: "Canvas",
        rows: [
          { shortcut: "new-chat" },
          { shortcut: "new-document" },
          { shortcut: "tidy" },
          { shortcut: "right-click" },
          { shortcut: "drop-file" },
          { shortcut: "shift-drag" },
        ],
      };
    case "chat":
      return {
        title: selection.suggestion ? "Chat with changes suggested" : "Chat",
        rows: [
          { shortcut: "focus-node", label: "Open" },
          { shortcut: "double-click" },
          { shortcut: "drag-handle" },
          { shortcut: "drag-corner" },
          { shortcut: "delete-selection" },
        ],
      };
    case "document":
      return {
        title: "Document",
        rows: [
          { shortcut: "focus-node", label: "Edit" },
          { shortcut: "double-click" },
          { shortcut: "drag-handle", label: "Connect into a chat" },
          { shortcut: "drag-corner" },
          { shortcut: "delete-selection" },
        ],
      };
    case "group":
      return {
        title: "Group",
        rows: [{ shortcut: "ungroup" }, { shortcut: "double-click" }, { shortcut: "delete-selection", label: "Delete with its nodes" }],
      };
    case "nodes":
      return {
        title: "Selection",
        rows: [{ shortcut: "group" }, { shortcut: "shift-click" }, { shortcut: "delete-selection" }],
      };
    case "connections":
      return {
        title: selection.count === 1 ? "Connection" : "Connections",
        rows: [{ shortcut: "delete-selection" }],
      };
  }
}
