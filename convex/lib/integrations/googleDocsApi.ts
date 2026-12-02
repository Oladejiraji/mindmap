/*
 * Google Docs' API, as the calls Mindmap makes, with the user's token: a
 * doc as markdown for the AI, as numbered paragraphs it can edit, and its
 * edits as the API's requests. Google's Docs MCP server offers the same
 * calls (its read_doc is documents.get, its update_doc
 * documents.batchUpdate), so a client talking to it could stand in.
 */

const TIMEOUT_MS = 10_000;

/** The parts of a Google Doc Mindmap reads (documents.get). */
export type GoogleDoc = {
  title?: string;
  /** Which version this is: an edit made against it is refused once the doc has moved on. */
  revisionId?: string;
  body?: Section;
  headers?: Record<string, Section>;
  footers?: Record<string, Section>;
  footnotes?: Record<string, Section>;
  lists?: Record<string, { listProperties?: { nestingLevels?: { glyphType?: string }[] } }>;
  /** Each paragraph style's text style (headings are bold…), which runs inherit. */
  namedStyles?: { styles?: { namedStyleType?: string; textStyle?: TextStyle }[] };
};

type Section = { content?: StructuralElement[] };

type StructuralElement = {
  /** Where it sits in the doc, in UTF-16 code units; `endIndex` is past its closing newline. */
  startIndex?: number;
  endIndex?: number;
  paragraph?: Paragraph;
  table?: { tableRows?: { tableCells?: Section[] }[] };
};

type Paragraph = {
  elements?: ParagraphElement[];
  paragraphStyle?: { namedStyleType?: string };
  bullet?: { listId?: string; nestingLevel?: number };
};

type TextStyle = { bold?: boolean; italic?: boolean; strikethrough?: boolean; link?: { url?: string } };

type ParagraphElement = {
  textRun?: { content?: string; textStyle?: TextStyle };
  /** Smart chips: an @-mentioned person, a link shown as a chip, a date. */
  person?: { personProperties?: { name?: string; email?: string } };
  richLink?: { richLinkProperties?: { title?: string; uri?: string } };
  dateElement?: { dateElementProperties?: { displayText?: string } };
  footnoteReference?: { footnoteId?: string; footnoteNumber?: string };
};

export type DocsClient = {
  /** The doc, or the HTTP status it was refused with (0: unreachable). */
  getDocument: (documentId: string) => Promise<{ ok: true; doc: GoogleDoc } | { ok: false; status: number }>;
  /**
   * Applies `requests` (see editRequests) as normal edits, only if the doc
   * is still at `revisionId`: all or none. The HTTP status it was refused
   * with, if it was (0: unreachable).
   */
  batchUpdate: (
    documentId: string,
    requests: object[],
    revisionId: string,
  ) => Promise<{ ok: true } | { ok: false; status: number; message: string }>;
};

/** The Docs REST API, as `token`'s user. */
export function restDocsClient(token: string, fetchFn: typeof fetch = fetch): DocsClient {
  return {
    getDocument: async (documentId) => {
      try {
        const response = await fetchFn(
          `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}?fields=title,revisionId,body,headers,footers,footnotes,lists,namedStyles`,
          { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        if (!response.ok) return { ok: false, status: response.status };
        return { ok: true, doc: (await response.json()) as GoogleDoc };
      } catch {
        return { ok: false, status: 0 };
      }
    },
    batchUpdate: async (documentId, requests, revisionId) => {
      try {
        const response = await fetchFn(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ requests, writeControl: { requiredRevisionId: revisionId } }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) {
          const message = (await response.text()).slice(0, 500);
          console.warn(`[googleDocs] batchUpdate refused (${response.status}):`, message);
          return { ok: false, status: response.status, message };
        }
        return { ok: true };
      } catch {
        return { ok: false, status: 0, message: "" };
      }
    },
  };
}

const HEADINGS: Record<string, string> = {
  TITLE: "#",
  HEADING_1: "#",
  HEADING_2: "##",
  HEADING_3: "###",
  HEADING_4: "####",
  HEADING_5: "#####",
  HEADING_6: "######",
};

/**
 * A Google Doc as markdown, for the AI: the same content Google's own
 * markdown export gives a public doc. Headings, paragraphs, lists (nested,
 * numbered or not), bold, italic, strikethrough, links, tables (each cell's
 * paragraphs on one line, as Google does), smart chips as their text,
 * headers above, and footers and footnotes below. Images are left out, as
 * Google's export leaves them out of a public doc's copy.
 */
export function docToMarkdown(doc: GoogleDoc): string {
  const parts = [
    ...Object.values(doc.headers ?? {}).map((header) => sectionMarkdown(header, doc)),
    sectionMarkdown(doc.body ?? {}, doc),
    ...Object.values(doc.footers ?? {}).map((footer) => sectionMarkdown(footer, doc)),
    ...Object.entries(doc.footnotes ?? {}).map(
      ([id, note]) => `[^${footnoteNumber(doc, id)}]: ${sectionMarkdown(note, doc).replace(/\n+/g, " ")}`,
    ),
  ];
  return parts.filter(Boolean).join("\n\n");
}

function sectionMarkdown(section: Section, doc: GoogleDoc): string {
  return blocksMarkdown(section.content ?? [], doc);
}

function blocksMarkdown(content: StructuralElement[], doc: GoogleDoc): string {
  const blocks: { text: string; list: boolean }[] = [];
  for (const element of content) {
    if (element.paragraph) {
      const block = paragraphBlock(element.paragraph, doc, false);
      if (block) blocks.push(block);
    } else if (element.table) {
      const table = tableMarkdown(element.table, doc);
      if (table) blocks.push({ text: table, list: false });
    }
  }
  // List items sit on consecutive lines; everything else is a paragraph apart.
  return blocks
    .map((block, i) => (i === 0 ? "" : block.list && blocks[i - 1].list ? "\n" : "\n\n") + block.text)
    .join("");
}

/** A paragraph as a block. In a table cell, a heading reads as bold text (a cell can't hold a heading), as Google does. */
function paragraphBlock(paragraph: Paragraph, doc: GoogleDoc, inTable: boolean): { text: string; list: boolean } | null {
  const styleType = paragraph.paragraphStyle?.namedStyleType ?? "";
  const inherited = doc.namedStyles?.styles?.find((style) => style.namedStyleType === styleType)?.textStyle ?? {};
  const heading = HEADINGS[styleType];
  // Outside tables a heading's own marker says it's a heading; its inherited bold would only repeat that.
  const text = inlineMarkdown(paragraph.elements ?? [], heading && !inTable ? { ...inherited, bold: false } : inherited);
  if (!text) return null;
  if (paragraph.bullet) {
    const level = paragraph.bullet.nestingLevel ?? 0;
    const glyph = doc.lists?.[paragraph.bullet.listId ?? ""]?.listProperties?.nestingLevels?.[level]?.glyphType;
    const numbered = !!glyph && glyph !== "GLYPH_TYPE_UNSPECIFIED" && glyph !== "NONE";
    return { text: `${"  ".repeat(level)}${numbered ? "1." : "-"} ${text}`, list: true };
  }
  return { text: heading && !inTable ? `${heading} ${text}` : text, list: false };
}

/**
 * A paragraph's elements as inline markdown. Neighbouring runs with the
 * same style are joined first, so styles don't stutter ("**a****b**").
 */
function inlineMarkdown(elements: ParagraphElement[], inherited: TextStyle): string {
  const runs: { text: string; style: TextStyle }[] = [];
  const add = (text: string, own: TextStyle = {}) => {
    // A run's own setting wins; one it doesn't set comes from its paragraph style.
    const style: TextStyle = {
      bold: own.bold ?? inherited.bold,
      italic: own.italic ?? inherited.italic,
      strikethrough: own.strikethrough ?? inherited.strikethrough,
      link: own.link,
    };
    const last = runs.at(-1);
    if (last && styleKey(last.style) === styleKey(style)) last.text += text;
    else runs.push({ text, style });
  };
  for (const element of elements) {
    if (element.textRun?.content) {
      // Line breaks inside a paragraph (\v) read as spaces; its own ending newline goes.
      add(element.textRun.content.replace(/\v/g, " ").replace(/\n/g, ""), element.textRun.textStyle);
    } else if (element.person?.personProperties) {
      const { name, email } = element.person.personProperties;
      add(name && email ? `${name} (${email})` : (name ?? email ?? ""));
    } else if (element.richLink?.richLinkProperties) {
      const { title, uri } = element.richLink.richLinkProperties;
      add(title ?? uri ?? "", uri ? { link: { url: uri } } : {});
    } else if (element.dateElement?.dateElementProperties?.displayText) {
      add(element.dateElement.dateElementProperties.displayText);
    } else if (element.footnoteReference?.footnoteNumber) {
      add(`[^${element.footnoteReference.footnoteNumber}]`);
    }
  }
  return runs.map(styled).join("").trim();
}

function styleKey(style: TextStyle): string {
  return [!!style.bold, !!style.italic, !!style.strikethrough, style.link?.url ?? ""].join("|");
}

/** A run with its markers, the spaces around it kept outside them ("**bold** " not "**bold **"). */
function styled({ text, style }: { text: string; style: TextStyle }): string {
  const [, lead = "", core = "", trail = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [];
  if (!core) return text;
  let out = core;
  if (style.strikethrough) out = `~~${out}~~`;
  if (style.italic) out = `*${out}*`;
  if (style.bold) out = `**${out}**`;
  if (style.link?.url) out = `[${out}](${style.link.url})`;
  return lead + out + trail;
}

/** A table as a markdown table, its first row as the header, each cell's paragraphs on one line. */
function tableMarkdown(table: NonNullable<StructuralElement["table"]>, doc: GoogleDoc): string {
  const rows = (table.tableRows ?? []).map((row) =>
    (row.tableCells ?? []).map((cell) =>
      (cell.content ?? [])
        .flatMap((element) => (element.paragraph ? [paragraphBlock(element.paragraph, doc, true)?.text ?? ""] : []))
        .filter(Boolean)
        .join(" ")
        .replace(/\|/g, "\\|"),
    ),
  );
  if (rows.length === 0) return "";
  const width = Math.max(...rows.map((row) => row.length));
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  return [line(rows[0]), line(Array<string>(width).fill("---")), ...rows.slice(1).map(line)].join("\n");
}

/** A footnote's number, from the reference to it in the text. */
function footnoteNumber(doc: GoogleDoc, id: string): string {
  const sections = [doc.body, ...Object.values(doc.headers ?? {}), ...Object.values(doc.footers ?? {})];
  const elements = sections.flatMap((section) => paragraphsIn(section?.content ?? [])).flatMap((p) => p.elements ?? []);
  return elements.find((e) => e.footnoteReference?.footnoteId === id)?.footnoteReference?.footnoteNumber ?? id;
}

function paragraphsIn(content: StructuralElement[]): Paragraph[] {
  return content.flatMap((element) =>
    element.paragraph
      ? [element.paragraph]
      : (element.table?.tableRows ?? []).flatMap((row) => (row.tableCells ?? []).flatMap((cell) => paragraphsIn(cell.content ?? []))),
  );
}

// ---------------------------------------------------------------------------
// Editing

/**
 * A paragraph the AI can edit: its markdown as shown, and where it sits.
 * `last`: its closing newline can't be deleted, because it ends its body
 * or table cell, or comes right before a table or section break.
 */
export type EditableBlock = { text: string; start: number; end: number; last: boolean };

/** A doc as the AI edits it: numbered paragraphs, and what's around them, shown but not editable. */
export type EditableDoc = { blocks: EditableBlock[]; before: string; after: string };

/**
 * The doc's body as numbered paragraphs the AI can edit, one block each,
 * a table's cells' paragraphs in reading order; headers above, and footers
 * and footnotes below, shown but not editable. Empty paragraphs aren't
 * blocks. Null if Google didn't say where things are.
 */
export function docToBlocks(doc: GoogleDoc): EditableDoc | null {
  const blocks: EditableBlock[] = [];
  const collect = (content: StructuralElement[]): boolean => {
    const elements = content.filter((element) => element.startIndex !== undefined || element.paragraph || element.table);
    for (const [i, element] of elements.entries()) {
      if (!element.paragraph && !element.table) continue;
      if (element.table) {
        for (const row of element.table.tableRows ?? []) {
          for (const cell of row.tableCells ?? []) if (!collect(cell.content ?? [])) return false;
        }
        continue;
      }
      if (element.startIndex === undefined || element.endIndex === undefined) return false;
      const block = paragraphBlock(element.paragraph!, doc, false);
      const next = elements[i + 1];
      // Ends the body or cell, or comes before a table or section break: Google keeps that newline.
      const last = !next || !next.paragraph;
      if (block) blocks.push({ text: block.text, start: element.startIndex, end: element.endIndex, last });
    }
    return true;
  };
  if (!collect(doc.body?.content ?? [])) return null;
  const sections = (map: Record<string, Section> | undefined) => Object.values(map ?? {}).map((section) => sectionMarkdown(section, doc));
  const notes = Object.entries(doc.footnotes ?? {}).map(
    ([id, note]) => `[^${footnoteNumber(doc, id)}]: ${sectionMarkdown(note, doc).replace(/\n+/g, " ")}`,
  );
  return {
    blocks,
    before: sections(doc.headers).filter(Boolean).join("\n\n"),
    after: [...sections(doc.footers), ...notes].filter(Boolean).join("\n\n"),
  };
}

/** Text for one or more paragraphs, from the AI's markdown: the words (a line each), and where they're bold, italic or a link. */
type Styled = { text: string; spans: { start: number; end: number; style: TextStyle }[] };

/**
 * Markdown the AI wrote as paragraphs' text and inline styles. A
 * paragraph's own style (heading, bullet) is the doc's, so its markers
 * ("## ", "- ", "1. ") are dropped.
 */
export function styledParagraphs(markdown: string): Styled {
  const lines = markdown
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/, "").trim())
    .filter(Boolean);
  let text = "";
  const spans: Styled["spans"] = [];
  // As markdown reads them: an escaped marker ("\_") isn't one, and underscores inside a word aren't emphasis.
  const inline =
    /(?<!\\)\*\*(.+?)(?<!\\)\*\*|(?<![\\\w])__(.+?)__(?!\w)|(?<![\\*])\*(?!\*)(.+?)(?<![\\*])\*(?!\*)|(?<![\\\w])_(.+?)(?<!\\)_(?!\w)|\[([^\]]+)\]\(([^)\s]+)\)/g;
  for (const [n, line] of lines.entries()) {
    if (n > 0) text += "\n";
    let last = 0;
    for (const match of line.matchAll(inline)) {
      text += unescapeMarkdown(line.slice(last, match.index));
      const [, bold1, bold2, italic1, italic2, label, url] = match;
      const words = unescapeMarkdown(bold1 ?? bold2 ?? italic1 ?? italic2 ?? label ?? "");
      const style: TextStyle = bold1 || bold2 ? { bold: true } : italic1 || italic2 ? { italic: true } : { link: { url } };
      spans.push({ start: text.length, end: text.length + words.length, style });
      text += words;
      last = match.index + match[0].length;
    }
    text += unescapeMarkdown(line.slice(last));
  }
  return { text, spans };
}

/** Markdown's backslash escapes ("\_") as the characters. */
function unescapeMarkdown(text: string): string {
  return text.replace(/\\([\\`*_[\]~#.!-])/g, "$1");
}

/** An edit to numbered blocks, as the AI suggests it (lib/document's DocumentEdit). */
type BlockEdit =
  | { type: "replace"; block: number; markdown: string }
  | { type: "insert"; after: number; markdown: string }
  | { type: "delete"; block: number };

/**
 * The Docs API requests for `edits` to `blocks`, which must be the doc's
 * blocks at the revision they'll be applied to. They run from the end of
 * the doc back, so each one's positions are still right when it runs. A
 * rewritten paragraph keeps its own style (heading, bullet, spacing); its
 * new text takes only the bold, italic and links written in it.
 */
export function editRequests(blocks: EditableBlock[], edits: BlockEdit[]): object[] {
  const at = (n: number) => {
    const block = blocks[n - 1];
    if (!block) throw new Error(`There's no block ${n}`);
    return block;
  };
  // Where the body's text starts: before the first block, or at 1 (after the doc's opening section break) if it has none.
  const top = blocks[0]?.start ?? 1;
  // The later in the doc an edit is, the sooner it runs. Inserts at the same spot each go in front of the
  // one before, so the later of them runs first, and they land in the order written.
  const planned = edits.map((edit, order) => ({
    edit,
    order,
    anchor: edit.type !== "insert" ? at(edit.block).start : edit.after === 0 ? top - 0.5 : at(edit.after).end - 0.5,
  }));
  planned.sort((a, b) => b.anchor - a.anchor || b.order - a.order);

  const requests: object[] = [];
  /** Inserts `text` at `index`; its styles (spans, from `index + offset`) replace whatever it would inherit. */
  const write = (index: number, text: string, styled: Styled, offset: number) => {
    requests.push({ insertText: { location: { index }, text } });
    const from = index + offset;
    requests.push({
      updateTextStyle: {
        range: { startIndex: from, endIndex: from + styled.text.length },
        textStyle: {},
        fields: "bold,italic,strikethrough,link",
      },
    });
    for (const span of styled.spans) {
      if (span.end <= span.start) continue;
      requests.push({
        updateTextStyle: {
          range: { startIndex: from + span.start, endIndex: from + span.end },
          textStyle: span.style,
          fields: Object.keys(span.style).join(","),
        },
      });
    }
  };

  for (const { edit } of planned) {
    if (edit.type === "replace") {
      const block = at(edit.block);
      const styled = styledParagraphs(edit.markdown);
      if (block.end - 1 > block.start) {
        requests.push({ deleteContentRange: { range: { startIndex: block.start, endIndex: block.end - 1 } } });
      }
      if (styled.text) write(block.start, styled.text, styled, 0);
    } else if (edit.type === "insert") {
      const styled = styledParagraphs(edit.markdown);
      if (!styled.text) continue;
      if (edit.after === 0) {
        // Before the first block: the text, then a newline that ends it as its own paragraph.
        write(top, `${styled.text}\n`, styled, 0);
      } else {
        // After a block: a newline at its end starts a new paragraph, styled like it.
        write(at(edit.after).end - 1, `\n${styled.text}`, styled, 1);
      }
    } else {
      const block = at(edit.block);
      const previous = blocks[edit.block - 2];
      if (!block.last) {
        requests.push({ deleteContentRange: { range: { startIndex: block.start, endIndex: block.end } } });
      } else if (previous && previous.end === block.start) {
        // The last paragraph keeps its newline: the one before it goes instead.
        requests.push({ deleteContentRange: { range: { startIndex: block.start - 1, endIndex: block.end - 1 } } });
      } else if (block.end - 1 > block.start) {
        // Alone where it is: only its text can go.
        requests.push({ deleteContentRange: { range: { startIndex: block.start, endIndex: block.end - 1 } } });
      }
    }
  }
  return requests;
}
