/*
 * Files dropped on the canvas: which ones it can take (markdown, for now),
 * what each is called, and where each lands. Pure, so it's tested without
 * a canvas.
 */

/** How many files one drop adds; the backend refuses more. */
export const MAX_DROPPED = 20;

const MARKDOWN = /\.(md|markdown|mdown|mkd)$/i;

type FileLike = { name: string; type: string };

/** Whether the canvas can take the file: markdown, by its name or its type. */
export function isMarkdown(file: FileLike): boolean {
  return MARKDOWN.test(file.name) || file.type === "text/markdown";
}

/** The files it can take, and the ones it can't, in the order dropped. */
export function sortDropped<F extends FileLike>(files: readonly F[]): { markdown: F[]; other: F[] } {
  return {
    markdown: files.filter(isMarkdown),
    other: files.filter((file) => !isMarkdown(file)),
  };
}

/** A file's name without its extension: "Launch plan.md" is "Launch plan". */
export function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, "").trim();
}

/**
 * Where each new document goes: the first with its header's middle at
 * the drop point, the rest in a row to its right.
 */
export function dropPositions(
  count: number,
  at: { x: number; y: number },
  width: number,
  gap = 40,
): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => ({ x: at.x - width / 2 + i * (width + gap), y: at.y - 20 }));
}
