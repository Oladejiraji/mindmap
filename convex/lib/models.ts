// Claude model IDs. Swap here, not at call sites.
export const CHAT_MODEL = "claude-sonnet-4-6";
export const TITLE_MODEL = "claude-haiku-4-5";

/** The most web pages one reply can read. */
export const MAX_PAGE_READS = 5;
/** The most of one page a reply reads, in tokens, so a huge page can't crowd out the rest. */
export const MAX_PAGE_TOKENS = 25_000;
/** The most web searches one reply can make. Each costs a cent, plus its results as input. */
export const MAX_SEARCHES = 3;
