import { describe, expect, test } from "vitest";
import { dropPositions, imageCardSize, isMarkdown, sortDropped, titleFromFileName } from "./dropped-files";

const file = (name: string, type = "", size = 100) => ({ name, type, size });

describe("dropped files", () => {
  test("takes markdown by extension or type", () => {
    expect(isMarkdown(file("plan.md"))).toBe(true);
    expect(isMarkdown(file("PLAN.MARKDOWN"))).toBe(true);
    // Some systems send no extension but say what it is.
    expect(isMarkdown(file("notes", "text/markdown"))).toBe(true);
    expect(isMarkdown(file("photo.png", "image/png"))).toBe(false);
  });

  test("sorts a drop into markdown, images and PDFs, and the rest with why, keeping the order", () => {
    const { markdown, media, refused } = sortDropped([
      file("a.md"),
      file("shot.png", "image/png"),
      file("notes.txt", "text/plain"),
      file("brief.pdf", "application/pdf"),
      file("huge.jpg", "image/jpeg", 6 * 1024 * 1024),
    ]);
    expect(markdown.map((f) => f.name)).toEqual(["a.md"]);
    expect(media.map((m) => [m.file.name, m.kind])).toEqual([
      ["shot.png", "image"],
      ["brief.pdf", "pdf"],
    ]);
    expect(refused).toEqual([
      { name: "notes.txt", reason: "Not a markdown file, image or PDF" },
      { name: "huge.jpg", reason: "Images can be up to 5MB" },
    ]);
  });

  test("names a card after its file, without the extension", () => {
    expect(titleFromFileName("Launch plan.md")).toBe("Launch plan");
    expect(titleFromFileName("v1.2 notes.md")).toBe("v1.2 notes");
    expect(titleFromFileName("README")).toBe("README");
  });

  test("lays cards of different widths out in a row from the drop point", () => {
    expect(dropPositions([200, 300], { x: 500, y: 300 })).toEqual([
      { x: 400, y: 280 },
      { x: 640, y: 280 },
    ]);
  });

  test("sizes an image card to the picture, within limits", () => {
    expect(imageCardSize({ width: 1600, height: 900 })).toEqual({ width: 320, height: 228 });
    // A very tall screenshot is capped; a very wide one keeps a usable height.
    expect(imageCardSize({ width: 400, height: 4000 }).height).toBe(688);
    expect(imageCardSize({ width: 4000, height: 100 }).height).toBe(168);
  });
});
