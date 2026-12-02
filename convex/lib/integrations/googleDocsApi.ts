/*
 * Google Docs' API, as the calls Mindmap makes, with the user's token, and
 * a doc as markdown for the AI. Google's Docs MCP server offers the same
 * calls (its read_doc is documents.get, its update_doc
 * documents.batchUpdate), so a client talking to it could stand in for
 * this one. For now it reads only.
 */

const TIMEOUT_MS = 10_000;

/** The parts of a Google Doc Mindmap reads (documents.get). */
export type GoogleDoc = {
  title?: string;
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
};

/** The Docs REST API, as `token`'s user. */
export function restDocsClient(token: string, fetchFn: typeof fetch = fetch): DocsClient {
  return {
    getDocument: async (documentId) => {
      try {
        const response = await fetchFn(
          `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}?fields=title,body,headers,footers,footnotes,lists,namedStyles`,
          { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        if (!response.ok) return { ok: false, status: response.status };
        return { ok: true, doc: (await response.json()) as GoogleDoc };
      } catch {
        return { ok: false, status: 0 };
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
