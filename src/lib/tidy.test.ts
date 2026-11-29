import { describe, expect, test } from "vitest";
import { tidyLayout, type TidyBox } from "./tidy";

const card = (id: string, x = 0, y = 0, groupId?: string): TidyBox => ({
  id,
  x,
  y,
  width: 300,
  height: 200,
  groupId,
  isGroup: false,
});
const group = (id: string): TidyBox => ({ id, x: 0, y: 0, width: 200, height: 44, isGroup: true });

describe("tidyLayout", () => {
  test("each node sits right of what it reads", () => {
    const at = tidyLayout([card("video"), card("doc", 50, 900), card("chat", -400, 300)], [
      { from: "video", to: "doc" },
      { from: "doc", to: "chat" },
    ]);
    expect(at.get("video")!.x).toBeLessThan(at.get("doc")!.x);
    expect(at.get("doc")!.x).toBeLessThan(at.get("chat")!.x);
  });

  test("keeps the canvas's top-left corner where it was", () => {
    const at = tidyLayout([card("a", 100, 50), card("b", 900, 700)], [{ from: "a", to: "b" }]);
    const xs = [...at.values()].map((p) => p.x);
    const ys = [...at.values()].map((p) => p.y);
    expect(Math.min(...xs)).toBe(100);
    expect(Math.min(...ys)).toBe(50);
  });

  test("a connection from a group puts its members left of what reads it", () => {
    const at = tidyLayout([group("g"), card("a", 0, 0, "g"), card("b", 0, 300, "g"), card("chat")], [
      { from: "g", to: "chat" },
    ]);
    expect(at.get("a")!.x).toBeLessThan(at.get("chat")!.x);
    expect(at.get("b")!.x).toBeLessThan(at.get("chat")!.x);
  });

  test("a group's card sits just above its members", () => {
    const at = tidyLayout([group("g"), card("a", 0, 0, "g"), card("b", 0, 300, "g")], []);
    const top = Math.min(at.get("a")!.y, at.get("b")!.y);
    expect(at.get("g")!.y).toBeLessThan(top);
    expect(at.get("g")!.x).toBe(Math.min(at.get("a")!.x, at.get("b")!.x));
  });

  test("an empty canvas lays out nothing", () => {
    expect(tidyLayout([group("g")], [])).toEqual(new Map());
  });
});
