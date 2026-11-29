import { describe, expect, test } from "vitest";
import type { Id } from "../_generated/dataModel";
import type { PromptContext } from "./context";
import { readSuggestion } from "./suggestions";
import { PROPOSE_TOOL } from "./tools";

const chat = "chat" as Id<"nodes">;
const doc = "doc" as Id<"nodes">;
const other = "other" as Id<"nodes">;
const context: PromptContext = {
  node: { nodeId: chat, title: "Pricing chat", type: "chat" },
  upstream: [
    { handle: "n1", nodeId: doc, type: "document", title: "Plans", body: "Free\n\nTeam $24", version: 4 },
    { handle: "n2", nodeId: other, type: "chat", title: "Research", body: "User: hi" },
  ],
  leftOut: 0,
  messages: [],
};
const call = (input: Record<string, unknown>) =>
  [
    { type: "tool-call", toolCallId: "c", toolName: PROPOSE_TOOL, input: { reason: " Why ", ...input }, dynamic: false },
  ] as unknown as Parameters<typeof readSuggestion>[0];

describe("readSuggestion", () => {
  test("edits a document it was shown, against the version it read", () => {
    const changes = [{ type: "replace", block: 2, markdown: "Team $18" }];
    expect(readSuggestion(call({ edits: [{ document: "n1", changes }] }), context)).toEqual({
      reason: "Why",
      ops: [{ op: "editDocument", nodeId: doc, baseVersion: 4, edits: changes }],
    });
  });

  test("drops edits that don't fit, and edits to a chat", () => {
    const bad = [{ type: "delete", block: 9 }];
    const good = [{ type: "delete", block: 1 }];
    expect(readSuggestion(call({ edits: [{ document: "n1", changes: bad }, { document: "n2", changes: good }] }), context)).toBeUndefined();
  });

  test("makes new nodes and connects them by ref, this, or an upstream id", () => {
    const result = readSuggestion(
      call({
        newNodes: [
          { ref: "new1", type: "document", title: "  Decision  ", content: "We pick $18" },
          { ref: "new2", type: "chat", title: "Annual billing" },
        ],
        connections: [
          { from: "new1", to: "this" },
          { from: "this", to: "new2" },
          { from: "n1", to: "new2" },
        ],
      }),
      context,
    );
    expect(result?.ops).toEqual([
      { op: "create", ref: "new1", type: "document", title: "Decision", content: "We pick $18" },
      { op: "create", ref: "new2", type: "chat", title: "Annual billing", content: "" },
      { op: "connect", from: { ref: "new1" }, to: { node: chat } },
      { op: "connect", from: { node: chat }, to: { ref: "new2" } },
      { op: "connect", from: { node: doc }, to: { ref: "new2" } },
    ]);
  });

  test("drops connections into something that can't read, to unknown names, to itself, and repeats", () => {
    const result = readSuggestion(
      call({
        newNodes: [{ ref: "new1", type: "document", title: "Notes" }],
        connections: [
          { from: "this", to: "new1" },
          { from: "n9", to: "this" },
          { from: "this", to: "this" },
          { from: "new1", to: "this" },
          { from: "new1", to: "this" },
        ],
      }),
      context,
    );
    expect(result?.ops.filter((op) => op.op === "connect")).toEqual([
      { op: "connect", from: { ref: "new1" }, to: { node: chat } },
    ]);
  });

  test("no tool call, or nothing left of it, is no suggestion", () => {
    expect(readSuggestion([], context)).toBeUndefined();
    expect(readSuggestion(call({ connections: [{ from: "x", to: "y" }] }), context)).toBeUndefined();
  });
});
