import { describe, expect, test } from "vitest";
import { canvasHints, canvasSelection, canvasShortcuts } from "./canvas-hints";
import { findShortcut } from "./shortcuts";

const node = (id: string, type: string) => ({ _id: id, data: { type } });
const none = new Set<string>();

describe("canvasSelection", () => {
  test("nothing, one node by type, several nodes, or only connections", () => {
    expect(canvasSelection({ nodes: [], connections: 0, suggestionNodeIds: none })).toEqual({ kind: "none" });
    expect(canvasSelection({ nodes: [node("d", "document")], connections: 0, suggestionNodeIds: none })).toEqual({ kind: "document" });
    expect(canvasSelection({ nodes: [node("g", "group")], connections: 0, suggestionNodeIds: none })).toEqual({ kind: "group" });
    expect(canvasSelection({ nodes: [node("a", "chat"), node("b", "chat")], connections: 0, suggestionNodeIds: none })).toEqual({ kind: "nodes" });
    expect(canvasSelection({ nodes: [], connections: 2, suggestionNodeIds: none })).toEqual({ kind: "connections", count: 2 });
  });

  test("a chat with changes waiting", () => {
    expect(canvasSelection({ nodes: [node("c", "chat")], connections: 0, suggestionNodeIds: new Set(["c"]) })).toEqual({
      kind: "chat",
      suggestion: true,
    });
    expect(canvasSelection({ nodes: [node("c", "chat")], connections: 0, suggestionNodeIds: none })).toEqual({
      kind: "chat",
      suggestion: false,
    });
  });

  test("a node with connections selected too counts as the node", () => {
    expect(canvasSelection({ nodes: [node("d", "document")], connections: 1, suggestionNodeIds: none })).toEqual({ kind: "document" });
  });
});

describe("canvasHints", () => {
  const labels = (selection: Parameters<typeof canvasHints>[0]) => canvasHints(selection).map((h) => h.label);

  test("with nothing selected: what you can add", () => {
    expect(canvasHints({ kind: "none" }).map((h) => h.shortcut)).toEqual(["new-chat", "new-document", "tidy"]);
  });

  test("a document says where its connection goes", () => {
    expect(labels({ kind: "document" })).toContain("Drag its handle into a chat to give it context");
  });

  test("a chat with changes waiting points at them first", () => {
    expect(labels({ kind: "chat", suggestion: true })[0]).toBe("Changes suggested: review them in the chat");
  });

  test("several nodes group; a group ungroups", () => {
    expect(canvasHints({ kind: "nodes" })[0].shortcut).toBe("group");
    expect(canvasHints({ kind: "group" })[0].shortcut).toBe("ungroup");
  });

  test("connections, one or several", () => {
    expect(labels({ kind: "connections", count: 1 })).toEqual(["Delete connection"]);
    expect(labels({ kind: "connections", count: 3 })).toEqual(["Delete connections"]);
  });

  test("never more than three hints", () => {
    const all = [
      { kind: "none" },
      { kind: "chat", suggestion: false },
      { kind: "chat", suggestion: true },
      { kind: "document" },
      { kind: "group" },
      { kind: "nodes" },
      { kind: "connections", count: 1 },
    ] as const;
    for (const selection of all) expect(canvasHints(selection).length).toBeLessThanOrEqual(3);
  });
});

describe("canvasShortcuts", () => {
  const all = [
    { kind: "none" },
    { kind: "chat", suggestion: false },
    { kind: "chat", suggestion: true },
    { kind: "document" },
    { kind: "group" },
    { kind: "nodes" },
    { kind: "connections", count: 2 },
  ] as const;

  test("a short list for each selection, every row a known shortcut", () => {
    for (const selection of all) {
      const { rows } = canvasShortcuts(selection);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.length).toBeLessThanOrEqual(6);
      for (const row of rows) expect(findShortcut(row.shortcut)).toBeDefined();
    }
  });

  test("names what it's about", () => {
    expect(canvasShortcuts({ kind: "document" }).title).toBe("Document");
    expect(canvasShortcuts({ kind: "connections", count: 1 }).title).toBe("Connection");
  });

  test("a document's handle connects into a chat", () => {
    const row = canvasShortcuts({ kind: "document" }).rows.find((r) => r.shortcut === "drag-handle");
    expect(row?.label).toBe("Connect into a chat");
  });
});
