import { describe, expect, test } from "vitest";
import { bytesMatch, fileKind, fileProblem } from "./files";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((v) => (typeof v === "string" ? [...v].map((c) => c.charCodeAt(0)) : [v])));

describe("which files can be nodes", () => {
  test("images and PDFs, by type", () => {
    expect(fileKind("image/png")).toBe("image");
    expect(fileKind("application/pdf")).toBe("pdf");
    expect(fileKind("image/heic")).toBeNull();
  });

  test("within Claude's limits", () => {
    expect(fileProblem("image/png", 5 * 1024 * 1024)).toBeNull();
    expect(fileProblem("image/png", 5 * 1024 * 1024 + 1)).toBe("Images can be up to 5MB");
    expect(fileProblem("application/pdf", 33 * 1024 * 1024)).toBe("PDFs can be up to 32MB");
    expect(fileProblem("text/plain", 10)).toMatch(/Only images/);
  });
});

describe("bytesMatch", () => {
  test("each type's opening bytes", () => {
    expect(bytesMatch("image/png", bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a))).toBe(true);
    expect(bytesMatch("image/jpeg", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(bytesMatch("image/gif", bytes("GIF89a"))).toBe(true);
    expect(bytesMatch("image/webp", bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe(true);
    expect(bytesMatch("application/pdf", bytes("%PDF-1.7"))).toBe(true);
  });

  test("a file renamed to look like another type doesn't match", () => {
    // A HEIC photo renamed to .png: an ISO box, not a PNG signature.
    expect(bytesMatch("image/png", bytes(0, 0, 0, 0x18, "ftypheic"))).toBe(false);
    expect(bytesMatch("application/pdf", bytes("<html>"))).toBe(false);
    expect(bytesMatch("image/webp", bytes("RIFF", 0, 0, 0, 0, "WAVE"))).toBe(false);
  });

  test("too short, or a type it doesn't know", () => {
    expect(bytesMatch("image/png", bytes(0x89, "P"))).toBe(false);
    expect(bytesMatch("text/plain", bytes("hello"))).toBe(false);
  });
});
