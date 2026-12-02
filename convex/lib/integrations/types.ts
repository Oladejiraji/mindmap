/** What a provider's fetch gives back: the page as markdown, or why it couldn't be read. */
export type Fetched = { ok: true; title: string; content: string } | { ok: false; problem: string };

/**
 * A place linked docs come from (Google Docs, later Notion…). Plain
 * functions, so the browser can use `parseLink` to spot pasted links.
 */
export type Provider = {
  /** Its name, shown as "Open in …" and under a linked doc's title. */
  label: string;
  /** What one of its pages is called, until its title is known ("Google Doc"). */
  noun: string;
  /** The page's id, if `text` is a link to one and nothing else. */
  parseLink: (text: string) => string | null;
  /** Where the page opens in the provider's own app. */
  openUrl: (externalId: string) => string;
  /** The provider's own read-only view of the page, embeddable in an iframe: what full screen shows. */
  previewUrl: (externalId: string) => string;
  /**
   * A picture of the page's first page, for its card and the palette. An
   * image, so the browser caches it. `version` (when the copy was fetched)
   * asks for a new one after a refresh.
   */
  thumbnailUrl: (externalId: string, version?: number) => string;
  /** Reads the page. Runs in an action. `fetchFn` is for tests. */
  fetch: (externalId: string, fetchFn?: typeof fetch) => Promise<Fetched>;
};
