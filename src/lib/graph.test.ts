import { describe, expect, test } from "vitest";
import { upstreamEdges } from "./graph";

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
