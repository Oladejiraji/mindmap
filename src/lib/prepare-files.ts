import { bytesMatch, IMAGE_TYPES, PDF_TYPE, type FileKind } from "@convex-lib/files";
import { imageCardSize, MAX_DROPPED, sortDropped, titleFromFileName } from "@/lib/dropped-files";
import { renderPdfPreview } from "@/lib/pdf-preview";

/*
 * Getting files from the user's computer ready to become nodes, wherever
 * they came in (dropped or pasted on the canvas, attached in a composer):
 * which ones can (lib/dropped-files, then each file's first bytes), and
 * what each node needs (an image's card size; a PDF's first page and
 * page count, drawn with pdf.js). Uploading is the caller's.
 */

type Size = { width: number; height: number };

export type ScreenedFile = { file: File; kind: FileKind | "document"; title: string };
export type Refused = { name: string; reason: string };

/** What a file picker for nodes accepts. */
export const FILE_ACCEPT = [".md", ".markdown", "text/markdown", ...IMAGE_TYPES, PDF_TYPE].join(",");

/** A PDF card's width; it's as tall as its first page needs, within limits. */
const PDF_CARD_WIDTH = 280;

/**
 * The files that can become nodes, in the order given (at most
 * MAX_DROPPED), and the ones that can't with why. Quick: reads only each
 * file's first bytes.
 */
export async function screenFiles(list: File[]): Promise<{ accepted: ScreenedFile[]; refused: Refused[]; overflow: boolean }> {
  const sorted = sortDropped(list);
  // A file whose first bytes aren't what its type says (a renamed HEIC, say)
  // is refused here: the server trusts the type the browser gives.
  const genuine = await Promise.all(sorted.media.map(({ file }) => startsRight(file)));
  const refused = [
    ...sorted.refused,
    ...sorted.media.filter((_, i) => !genuine[i]).map(({ file }) => ({ name: file.name, reason: "Its contents don't match its file type" })),
  ];
  const all: ScreenedFile[] = [
    ...sorted.markdown.map((file) => ({ file, kind: "document" as const, title: titleFromFileName(file.name) })),
    ...sorted.media
      .filter((_, i) => genuine[i])
      .map(({ file, kind }) => ({
        file,
        kind,
        title: titleFromFileName(file.name) || (kind === "image" ? "Pasted image" : "Untitled"),
      })),
  ];
  return { accepted: all.slice(0, MAX_DROPPED), refused, overflow: all.length > MAX_DROPPED };
}

export type MediaExtras = {
  size?: Size;
  /** A PDF's first page, as an image, and its page count. */
  preview?: Blob;
  pageCount?: number;
};

/** What an image or PDF node needs beyond the file; nothing if it can't be read (the type's defaults are used). */
export async function mediaExtras(file: File, kind: FileKind): Promise<MediaExtras> {
  if (kind === "image") {
    try {
      const bitmap = await createImageBitmap(file);
      const size = imageCardSize({ width: bitmap.width, height: bitmap.height });
      bitmap.close();
      return { size };
    } catch {
      return {};
    }
  }
  const preview = await renderPdfPreview(file);
  if (!preview) return {};
  return {
    preview: preview.image,
    pageCount: preview.pageCount,
    size: imageCardSize({ width: preview.width, height: preview.height }, PDF_CARD_WIDTH),
  };
}

/** Whether the file's first bytes are what its type says. */
async function startsRight(file: File): Promise<boolean> {
  return bytesMatch(file.type, new Uint8Array(await file.slice(0, 16).arrayBuffer()));
}
