import { describe, expect, test } from "vitest";
import { dropPositions, isMarkdown, sortDropped, titleFromFileName } from "./dropped-files";

const file = (name: string, type = "") => ({ name, type });

describe("dropped files", () => {
  test("takes markdown by extension or type", () => {
    expect(isMarkdown(file("plan.md"))).toBe(true);
    expect(isMarkdown(file("PLAN.MARKDOWN"))).toBe(true);
    // Some systems send no extension but say what it is.
    expect(isMarkdown(file("notes", "text/markdown"))).toBe(true);
    expect(isMarkdown(file("photo.png", "image/png"))).toBe(false);
    expect(isMarkdown(file("notes.txt", "text/plain"))).toBe(false);
  });

  test("sorts a drop into what it takes and what it doesn't, keeping the order", () => {
    const { markdown, other } = sortDropped([file("a.md"), file("b.pdf"), file("c.md"), file("d.png")]);
    expect(markdown.map((f) => f.name)).toEqual(["a.md", "c.md"]);
    expect(other.map((f) => f.name)).toEqual(["b.pdf", "d.png"]);
  });

  test("names a document after its file, without the extension", () => {
    expect(titleFromFileName("Launch plan.md")).toBe("Launch plan");
    expect(titleFromFileName("v1.2 notes.md")).toBe("v1.2 notes");
    expect(titleFromFileName("README")).toBe("README");
  });

  test("lays documents out in a row from the drop point", () => {
    expect(dropPositions(2, { x: 500, y: 300 }, 200)).toEqual([
      { x: 400, y: 280 },
      { x: 640, y: 280 },
    ]);
  });
});
