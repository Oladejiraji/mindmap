/*
 * Nodes as markdown, to copy or download. Each node's title is a heading,
 * with its content under it: a document's text, or a chat's conversation.
 * A group is a heading with its members under it. Content headings move
 * down to sit inside their node's. Pure, so it's tested without a database.
 */

export type ExportEntry = {
  title: string;
  /** A document's markdown, or a chat's conversation; none for a group. */
  body: string;
  /** A group's members. */
  members?: ExportEntry[];
};

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})(\s)/;

/** Moves a document's headings so the biggest is `level`. Code blocks are left alone. */
export function nestHeadings(markdown: string, level: number): string {
  const lines = markdown.split("\n");
  let inFence = false;
  let top = 7;
  for (const line of lines) {
    if (FENCE.test(line)) inFence = !inFence;
    else if (!inFence) top = Math.min(top, line.match(HEADING)?.[1].length ?? 7);
  }
  if (top === 7) return markdown;
  const shift = level - top;
  inFence = false;
  return lines
    .map((line) => {
      if (FENCE.test(line)) inFence = !inFence;
      if (inFence) return line;
      return line.replace(HEADING, (_, hashes: string, space: string) =>
        "#".repeat(Math.min(6, Math.max(1, hashes.length + shift))) + space,
      );
    })
    .join("\n");
}

/** A conversation as markdown: each turn labelled with who said it. */
export function transcript(turns: readonly { role: "user" | "assistant"; content: string }[]): string {
  return turns.map((turn) => `**${turn.role === "user" ? "You" : "Assistant"}:** ${turn.content.trim()}`).join("\n\n");
}

/** Entries as one markdown document, the first heading at `level` (1 is `#`). */
export function entriesMarkdown(entries: readonly ExportEntry[], level = 1): string {
  const sections: string[] = [];
  const visit = (entry: ExportEntry, depth: number) => {
    const at = Math.min(6, depth);
    sections.push(`${"#".repeat(at)} ${entry.title}`);
    const body = entry.body.trim();
    if (body) sections.push(nestHeadings(body, Math.min(6, at + 1)));
    for (const member of entry.members ?? []) visit(member, depth + 1);
  };
  for (const entry of entries) visit(entry, level);
  return sections.join("\n\n") + "\n";
}

/** A project as one document: its name, then its nodes. */
export function projectMarkdown(name: string, entries: readonly ExportEntry[]): string {
  return entries.length === 0 ? `# ${name}\n` : `# ${name}\n\n${entriesMarkdown(entries, 2)}`;
}
