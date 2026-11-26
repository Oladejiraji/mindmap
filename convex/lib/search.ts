/*
 * Helpers for search results: a short plain-text excerpt of a document
 * around where the search words appear.
 */

const SNIPPET_LENGTH = 160;
// How much of the text before the match to keep, so it reads in context.
const LEAD = 40;

/** The search's words, lowercased. */
export function searchTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Markdown as one line of plain text: no syntax, no line breaks. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, " ")
    .replace(/[*_`~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * About a line of the document around the first search word in it, cut
 * at word boundaries, with "…" where it's cut. The start of the document
 * when no word is found (the search matched it some other way).
 */
export function snippet(markdown: string, query: string): string {
  const text = plainText(markdown);
  const lower = text.toLowerCase();
  const found = searchTerms(query)
    .map((term) => lower.indexOf(term))
    .filter((i) => i >= 0);
  const at = found.length > 0 ? Math.min(...found) : 0;

  let start = Math.max(0, at - LEAD);
  if (start > 0) {
    const space = text.indexOf(" ", start);
    start = space >= 0 && space < at ? space + 1 : start;
  }
  let end = Math.min(text.length, start + SNIPPET_LENGTH);
  if (end < text.length) {
    const space = text.lastIndexOf(" ", end);
    end = space > at ? space : end;
  }
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}
