import { docToMarkdown, restDocsClient } from "./googleDocsApi";
import type { Fetched, Provider } from "./types";

/*
 * Google Docs. A doc shared as "Anyone with the link" is read through its
 * export URL, as Google's markdown, with no sign-in: always tried first,
 * so a public doc never goes through anyone's account. A doc that isn't
 * public sends Google's sign-in page instead; then it's read through the
 * Docs API with the owner's Google connection, if they have one.
 */

const LINK = /^https?:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([\w-]{20,})(?:[/?#]\S*)?$/;

export const NOT_PUBLIC =
  "This Google Doc is private. Connect Google to read it, or in Google Docs click Share and set General access to “Anyone with the link”.";
export const NO_ACCESS = "Your Google account can't open this doc. Ask its owner to share it with you.";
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
  connection: "google",
  fetch: async (docId, { fetchFn = fetch, accessToken } = {}) => {
    const published = await readPublic(docId, fetchFn);
    if (published.ok || published.problem !== NOT_PUBLIC) return published;
    const token = await accessToken?.();
    if (!token) return { ok: false, problem: NOT_PUBLIC, needs: { service: "google", reason: "connect" } };
    return await readPrivate(docId, token, fetchFn);
  },
};

/** A public doc, through its export URL: Google's own markdown. */
async function readPublic(docId: string, fetchFn: typeof fetch): Promise<Fetched> {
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
}

/** A private doc, through the Docs API as its owner, turned into markdown like the public export. */
async function readPrivate(docId: string, token: string, fetchFn: typeof fetch): Promise<Fetched> {
  const result = await restDocsClient(token, fetchFn).getDocument(docId);
  if (result.ok) return { ok: true, title: result.doc.title || "Google Doc", content: docToMarkdown(result.doc) };
  // The token was refused: connect again.
  if (result.status === 401) return { ok: false, problem: NOT_PUBLIC, needs: { service: "google", reason: "connect" } };
  // Connected, but not as someone who can open it.
  if (result.status === 403) return { ok: false, problem: NO_ACCESS, needs: { service: "google", reason: "noAccess" } };
  if (result.status === 404) return { ok: false, problem: NOT_FOUND };
  return { ok: false, problem: UNREACHABLE };
}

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
