/** Text with the search words in it picked out. */
export function Highlighted({ text, terms }: { text: string; terms: readonly string[] }) {
  if (terms.length === 0) return text;
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text.split(new RegExp(`(${escaped.join("|")})`, "gi")).map((part, i) =>
    // split with a capture group puts the matches at odd indices.
    i % 2 === 1 ? (
      <mark key={i} className="bg-transparent font-medium text-fg-primary">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
