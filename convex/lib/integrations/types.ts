import { v, type Infer } from "convex/values";
import type { AccessNeed } from "../connections/services";
import type { DocumentEdit } from "../document";

/**
 * A page as the AI can edit it: numbered paragraphs, each with where it
 * sits at the provider, and what's around them (shown, not editable). Only
 * for a page read as someone allowed to edit it, at `revisionId`.
 */
export const editableDocValidator = v.object({
  revisionId: v.string(),
  blocks: v.array(v.object({ text: v.string(), start: v.number(), end: v.number(), last: v.boolean() })),
  before: v.string(),
  after: v.string(),
});
export type EditableDoc = Infer<typeof editableDocValidator>;

/**
 * What a provider's fetch gives back: the page as markdown (and, read as
 * someone allowed to edit it, as editable paragraphs), or why it couldn't
 * be read, and what its owner could do about it (connect a service, or
 * use an account that can open it).
 */
export type Fetched =
  | {
      ok: true;
      title: string;
      content: string;
      editable?: EditableDoc;
      /** Asked to be read as its owner (to edit it), it couldn't be, so it was read as public, read-only: why. */
      editProblem?: string;
    }
  | { ok: false; problem: string; needs?: AccessNeed };

export type FetchOptions = {
  /** For tests. */
  fetchFn?: typeof fetch;
  /**
   * The doc owner's token for the provider's service, if they've connected
   * it. Only asked for when the page isn't public: a public page is always
   * read without it.
   */
  accessToken?: () => Promise<string | null>;
  /**
   * Its owner asked to edit it: read as them (with `accessToken`) even if
   * it's public, so it comes back editable. Otherwise a public page is
   * read without a token, read-only.
   */
  editing?: boolean;
};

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
  /** The service whose connection reads its private pages, if any. */
  connection?: AccessNeed["service"];
  /** Reads the page. Runs in an action. */
  fetch: (externalId: string, options?: FetchOptions) => Promise<Fetched>;
  /**
   * Applies edits to the page's numbered paragraphs, as read in `editable`,
   * with a token allowed to edit it; refused, saying why, if the page has
   * moved on since. Runs in an action. Only providers whose pages can be
   * edited have it.
   */
  edit?: (externalId: string, editable: EditableDoc, edits: DocumentEdit[], token: string, fetchFn?: typeof fetch) => Promise<{ ok: true } | { ok: false; problem: string }>;
};
