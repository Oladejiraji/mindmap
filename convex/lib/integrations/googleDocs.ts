import type { Provider } from "./types";

/*
 * Google Docs shared as "Anyone with the link": read through the doc's
 * export URL, as markdown, with no sign-in. A doc that isn't public sends
 * Google's sign-in page instead, so anything but markdown back means it
 * can't be read.
 */

const LINK = /^https?:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([\w-]{20,})(?:[/?#]\S*)?$/;

export const NOT_PUBLIC =
  "This Google Doc isn't public. In Google Docs, click Share and set General access to “Anyone with the link”.";
const NOT_FOUND = "Couldn't find that Google Doc. Check the link.";
const UNREACHABLE = "Couldn't reach Google Docs. Try again in a moment.";

/** Long enough for a big doc, short enough that a reply doesn't wait long on it. */
const TIMEOUT_MS = 10_000;

export const googleDocs: Provider = {
  label: "Google Docs",
  noun: "Google Doc",
  parseLink: (text) => LINK.exec(text.trim())?.[1] ?? null,
  openUrl: (docId) => `https://docs.google.com/document/d/${docId}/edit`,
  previewUrl: (docId) => `https://docs.google.com/document/d/${docId}/preview`,
  // Drive's thumbnail: the first page as a PNG, 800px wide, for any public file.
  thumbnailUrl: (docId, version) =>
    `https://drive.google.com/thumbnail?id=${docId}&sz=w800${version ? `&v=${version}` : ""}`,
  fetch: async (docId, fetchFn = fetch) => {
    let response: Response;
    try {
      response = await fetchFn(`https://docs.google.com/document/d/${docId}/export?format=md`, {
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return { ok: false, problem: UNREACHABLE };
    }
    if (response.status === 404) return { ok: false, problem: NOT_FOUND };
    if (response.status === 401 || response.status === 403) return { ok: false, problem: NOT_PUBLIC };
    if (!response.ok) return { ok: false, problem: UNREACHABLE };
    // Not public: Google answers with its sign-in page.
    if (!/markdown/i.test(response.headers.get("content-type") ?? "")) return { ok: false, problem: NOT_PUBLIC };
    return {
      ok: true,
      title: titleOf(response.headers.get("content-disposition")) ?? "Google Doc",
      content: withoutImages(await response.text()),
    };
  },
};

/** Drops embedded images: their data, inline as base64, can be most of the file. */
export function withoutImages(markdown: string): string {
  return markdown
    .replace(/^\[image\d+\]:\s*<data:[^>]*>\s*$/gm, "")
    .replace(/!\[[^\]]*\]\[image\d+\]/g, "")
    .replace(/\n{3,}/g, "\n\n");
}

/** The doc's name, from the download's file name ("Resume.md"). */
export function titleOf(contentDisposition: string | null): string | null {
  if (!contentDisposition) return null;
  let name = /filename="([^"]+)"/i.exec(contentDisposition)?.[1] ?? null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition)?.[1];
  if (encoded) {
    try {
      name = decodeURIComponent(encoded);
    } catch {}
  }
  return name?.replace(/\.md$/i, "").trim() || null;
}
