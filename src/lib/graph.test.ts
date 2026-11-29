import { describe, expect, test } from "vitest";
import { upstreamEdges, upstreamNodes } from "./graph";

const edge = (from: string, to: string) => ({ _id: `${from}${to}`, from, to });

describe("upstreamEdges", () => {
  test("follows connections back through other nodes", () => {
    // video → doc → chat, and notes → chat
    const edges = [edge("video", "doc"), edge("doc", "chat"), edge("notes", "chat")];
    expect(upstreamEdges(edges, "chat")).toEqual(new Set(["videodoc", "docchat", "noteschat"]));
  });

  test("leaves out what the node feeds, and what only its siblings read", () => {
    const edges = [edge("doc", "chat"), edge("chat", "next"), edge("other", "next")];
    expect(upstreamEdges(edges, "chat")).toEqual(new Set(["docchat"]));
  });

  test("a node reached two ways is walked once", () => {
    const edges = [edge("a", "b"), edge("a", "c"), edge("b", "d"), edge("c", "d"), edge("root", "a")];
    expect(upstreamEdges(edges, "d")).toEqual(new Set(["bd", "cd", "ab", "ac", "roota"]));
  });

  test("a node with nothing connected reads nothing", () => {
    expect(upstreamEdges([edge("a", "b")], "a")).toEqual(new Set());
  });
});

describe("upstreamNodes", () => {
  const node = (id: string, groupId?: string) => ({ _id: id, groupId, isGroup: false });
  const group = (id: string) => ({ _id: id, isGroup: true });

  test("nearest first, each once", () => {
    const nodes = [node("video"), node("doc"), node("chat"), node("notes")];
    const edges = [edge("video", "doc"), edge("doc", "chat"), edge("notes", "chat"), edge("video", "chat")];
    expect(upstreamNodes(nodes, edges, "chat")).toEqual(["doc", "notes", "video"]);
  });

  test("a group stands for its members, and the walk stops there", () => {
    const nodes = [group("g"), node("a", "g"), node("b", "g"), node("outside"), node("chat")];
    const edges = [edge("g", "chat"), edge("outside", "a")];
    expect(upstreamNodes(nodes, edges, "chat")).toEqual(["a", "b"]);
  });
});
