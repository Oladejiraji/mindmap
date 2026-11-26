import type { Command } from "./types";

/*
 * Which commands match what's typed, best first. A title that starts with
 * the query beats one with a word starting with it, which beats a keyword
 * match. Every typed word has to match somewhere. Ties keep the order
 * they came in (most specific scope first).
 */

const RANK = { titleStart: 0, wordStart: 1, keyword: 2, inside: 3 } as const;
type Rank = (typeof RANK)[keyof typeof RANK];

function words(text: string): string[] {
  return text.toLowerCase().split(/[\s/·:-]+/).filter(Boolean);
}

/** How well a command matches the typed words, or null if it doesn't. */
export function rankCommand(command: Command, query: string): number | null {
  const terms = words(query);
  if (terms.length === 0) return RANK.titleStart;
  const title = command.title.toLowerCase();
  const titleWords = words(command.title);
  const keywords = (command.keywords ?? []).flatMap(words);

  let worst: Rank = RANK.titleStart;
  for (const [i, term] of terms.entries()) {
    let rank: Rank;
    if (i === 0 && title.startsWith(term)) rank = RANK.titleStart;
    else if (titleWords.some((word) => word.startsWith(term))) rank = RANK.wordStart;
    else if (keywords.some((word) => word.startsWith(term))) rank = RANK.keyword;
    else if (title.includes(term)) rank = RANK.inside;
    else return null;
    worst = Math.max(worst, rank) as Rank;
  }
  return worst;
}

/** The commands that match, best first. */
export function matchCommands(commands: readonly Command[], query: string): Command[] {
  return commands
    .map((command, i) => ({ command, i, rank: rankCommand(command, query) }))
    .filter((m): m is typeof m & { rank: number } => m.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((m) => m.command);
}
