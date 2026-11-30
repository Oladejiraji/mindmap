/*
 * Which files can become nodes, and how big: images and PDFs, within what
 * Claude reads (it takes both directly, so nothing is extracted). The
 * canvas checks before uploading; the backend checks again when the node
 * is made. Plain data: safe to import anywhere.
 */

export type FileKind = "image" | "pdf";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export const PDF_TYPE = "application/pdf";

const MB = 1024 * 1024;
/** Claude's limit per image. */
export const MAX_IMAGE_BYTES = 5 * MB;
/** Claude's limit per PDF request. */
export const MAX_PDF_BYTES = 32 * MB;
/** A PDF's page-one preview, drawn in the browser when it's added. */
export const PREVIEW_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_PREVIEW_BYTES = 2 * MB;

/** What kind of node a file makes, by its media type; null if it can't make one. */
export function fileKind(mediaType: string): FileKind | null {
  if ((IMAGE_TYPES as readonly string[]).includes(mediaType)) return "image";
  if (mediaType === PDF_TYPE) return "pdf";
  return null;
}

/** Why a file can't become a node, or null if it can. */
export function fileProblem(mediaType: string, bytes: number): string | null {
  const kind = fileKind(mediaType);
  if (!kind) return "Only images (PNG, JPEG, GIF, WebP) and PDFs can be added";
  const max = kind === "image" ? MAX_IMAGE_BYTES : MAX_PDF_BYTES;
  if (bytes > max) return `${kind === "image" ? "Images" : "PDFs"} can be up to ${max / MB}MB`;
  return null;
}

/**
 * Whether a file's first bytes match the type it claims. The browser
 * checks this before uploading: a stored file's type is whatever the
 * browser said, and reading every file back on the server costs more
 * than it's worth (a mutation can read 16MB of files in all).
 */
export function bytesMatch(mediaType: string, bytes: Uint8Array): boolean {
  const starts = (...expected: number[]) => expected.every((b, i) => bytes[i] === b);
  const ascii = (text: string, at = 0) => [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  switch (mediaType) {
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/gif":
      return ascii("GIF87a") || ascii("GIF89a");
    case "image/webp":
      return ascii("RIFF") && ascii("WEBP", 8);
    case PDF_TYPE:
      return ascii("%PDF-");
    default:
      return false;
  }
}
