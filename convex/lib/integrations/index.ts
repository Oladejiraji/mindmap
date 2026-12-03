import { v, type Infer } from "convex/values";
import { googleDocs } from "./googleDocs";
import type { Provider } from "./types";

/*
 * Every provider linked docs can come from, by name. Adding one means
 * adding its module here: the linkedDoc node, its card, refreshing and
 * pasting links all go through this registry.
 */

export const providerValidator = v.union(v.literal("googleDocs"));
export type ProviderName = Infer<typeof providerValidator>;

export const PROVIDERS: Record<ProviderName, Provider> = {
  googleDocs,
};

/** Which provider `text` links to, and the page's id there; null if it isn't a link one knows. */
export function parseLink(text: string): { provider: ProviderName; externalId: string } | null {
  for (const [provider, def] of Object.entries(PROVIDERS) as [ProviderName, Provider][]) {
    const externalId = def.parseLink(text);
    if (externalId) return { provider, externalId };
  }
  return null;
}

export { editableDocValidator } from "./types";
export type { EditableDoc, Fetched, FetchOptions, Provider } from "./types";
