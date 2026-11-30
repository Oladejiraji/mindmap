import { fileKind, fileProblem, type FileKind } from "@convex-lib/files";

/*
 * Files dropped on the canvas: which ones it can take (markdown files
 * become documents; images and PDFs, file nodes), what each is called,
 * and where each lands. Pure, so it's tested without a canvas.
 */

/** How many files one drop adds; the backend refuses more. */
export const MAX_DROPPED = 20;

const MARKDOWN = /\.(md|markdown|mdown|mkd)$/i;

type FileLike = { name: string; type: string; size: number };

/** Whether the file is markdown, by its name or its type. */
export function isMarkdown(file: Pick<FileLike, "name" | "type">): boolean {
  return MARKDOWN.test(file.name) || file.type === "text/markdown";
}

/** A drop, sorted: markdown, images and PDFs, and the ones it can't take with why, in the order dropped. */
export function sortDropped<F extends FileLike>(
  files: readonly F[],
): { markdown: F[]; media: { file: F; kind: FileKind }[]; refused: { name: string; reason: string }[] } {
  const markdown: F[] = [];
  const media: { file: F; kind: FileKind }[] = [];
  const refused: { name: string; reason: string }[] = [];
  for (const file of files) {
    if (isMarkdown(file)) {
      markdown.push(file);
      continue;
    }
    const problem = fileProblem(file.type, file.size);
    if (problem) refused.push({ name: file.name, reason: fileKind(file.type) ? problem : "Not a markdown file, image or PDF" });
    else media.push({ file, kind: fileKind(file.type)! });
  }
  return { markdown, media, refused };
}

/** A file's name without its extension: "Launch plan.md" is "Launch plan". */
export function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, "").trim();
}

/**
 * Where each new card goes, given their widths: the first with its
 * header's middle at the drop point, the rest in a row to its right.
 */
export function dropPositions(widths: readonly number[], at: { x: number; y: number }, gap = 40): { x: number; y: number }[] {
  let x = at.x - (widths[0] ?? 0) / 2;
  return widths.map((width) => {
    const position = { x, y: at.y - 20 };
    x += width + gap;
    return position;
  });
}

/** The card's chrome above an image: padding, header and the gap under it. */
const IMAGE_CHROME = 48;

/** An image card's size: a fixed width, and as tall as the picture needs, within limits. */
export function imageCardSize(image: { width: number; height: number }, width = 320): { width: number; height: number } {
  const ratio = image.width > 0 ? image.height / image.width : 0.75;
  return { width, height: Math.round(Math.min(Math.max(width * ratio, 120), 640) + IMAGE_CHROME) };
}
