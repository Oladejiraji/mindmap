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
