import { describe, expect, test } from "vitest";
import { docToBlocks, docToMarkdown, editRequests, styledParagraphs, type GoogleDoc } from "./googleDocsApi";

/*
 * A private Google Doc, read through the Docs API, as markdown: the same
 * content Google's own export gives a public doc. Checked against Google's
 * export of a real resume (a layout table, headings, bold) while building.
 */

const run = (content: string, textStyle?: object) => ({ textRun: { content, textStyle } });
const para = (elements: object[], namedStyleType = "NORMAL_TEXT", bullet?: object) => ({
  paragraph: { elements, paragraphStyle: { namedStyleType }, ...(bullet && { bullet }) },
});
const NAMED = {
  styles: [
    { namedStyleType: "NORMAL_TEXT", textStyle: { bold: false } },
    { namedStyleType: "HEADING_1", textStyle: { bold: true } },
    { namedStyleType: "HEADING_2", textStyle: { bold: true } },
  ],
};

describe("a Google Doc as markdown", () => {
  test("headings, paragraphs and inline styles, with spaces kept outside the markers", () => {
    const doc: GoogleDoc = {
      namedStyles: NAMED,
      body: {
        content: [
          { sectionBreak: {} } as object,
          para([run("Experience\n")], "HEADING_1"),
          para([run("Built the "), run("design system ", { bold: true }), run("at "), run("Acme", { italic: true }), run(".\n")]),
          para([run("Old", { strikethrough: true }), run(" and "), run("site", { link: { url: "https://a.co" } }), run("\n")]),
          para([run("\n")]),
        ],
      },
    };
    expect(docToMarkdown(doc)).toBe(
      "# Experience\n\nBuilt the **design system** at *Acme*.\n\n~~Old~~ and [site](https://a.co)",
    );
  });

  test("runs inherit bold from their paragraph style unless they say otherwise, and same-style runs join", () => {
    const doc: GoogleDoc = {
      namedStyles: NAMED,
      body: {
        content: [
          {
            table: {
              tableRows: [
                {
                  tableCells: [
                    { content: [para([run("Designer, "), run("Acme", { bold: false }), run(" — Remote\n", { bold: false })], "HEADING_2")] },
                    { content: [para([run("Lead"), run(" "), run("role\n")]), para([run("Second line\n")])] },
                  ],
                },
              ],
            },
          },
        ],
      },
    };
    // In a table a heading reads as bold text, each cell's paragraphs on one line, as Google's export does.
    expect(docToMarkdown(doc)).toBe("| **Designer,** Acme — Remote | Lead role Second line |\n| --- | --- |");
  });

  test("lists: bullets and numbers, nested, on consecutive lines", () => {
    const doc: GoogleDoc = {
      lists: {
        b: { listProperties: { nestingLevels: [{ glyphType: "GLYPH_TYPE_UNSPECIFIED" }, {}] } },
        n: { listProperties: { nestingLevels: [{ glyphType: "DECIMAL" }] } },
      },
      body: {
        content: [
          para([run("Skills\n")]),
          para([run("Figma\n")], "NORMAL_TEXT", { listId: "b", nestingLevel: 0 }),
          para([run("Prototyping\n")], "NORMAL_TEXT", { listId: "b", nestingLevel: 1 }),
          para([run("First\n")], "NORMAL_TEXT", { listId: "n", nestingLevel: 0 }),
        ],
      },
    };
    expect(docToMarkdown(doc)).toBe("Skills\n\n- Figma\n  - Prototyping\n1. First");
  });

  test("smart chips as their text, headers above, footnotes below", () => {
    const doc: GoogleDoc = {
      headers: { h: { content: [para([run("Raji · Lagos\n")])] } },
      footnotes: { f1: { content: [para([run("Since 2024.\n")])] } },
      body: {
        content: [
          para([
            run("Email "),
            { person: { personProperties: { name: "Raji", email: "raji@example.com" } } },
            run(", portfolio "),
            { richLink: { richLinkProperties: { title: "Work", uri: "https://work.example.com" } } },
            run(", started "),
            { dateElement: { dateElementProperties: { displayText: "Jan 2024" } } },
            { footnoteReference: { footnoteId: "f1", footnoteNumber: "1" } },
            run("\n"),
          ]),
        ],
      },
    };
    expect(docToMarkdown(doc)).toBe(
      "Raji · Lagos\n\nEmail Raji (raji@example.com), portfolio [Work](https://work.example.com), started Jan 2024[^1]\n\n[^1]: Since 2024.",
    );
  });

  test("an empty doc is empty", () => {
    expect(docToMarkdown({ body: { content: [para([run("\n")])] } })).toBe("");
  });
});

describe("editing a Google Doc", () => {
  /** A paragraph at [start, end) (end past its newline). */
  const at = (start: number, text: string, extra: object = {}) => ({
    startIndex: start,
    endIndex: start + text.length,
    paragraph: { elements: [run(text)], paragraphStyle: { namedStyleType: "NORMAL_TEXT" } },
    ...extra,
  });

  test("its paragraphs as numbered blocks with where they sit, a table's cells in reading order", () => {
    const doc: GoogleDoc = {
      revisionId: "r1",
      body: {
        content: [
          { startIndex: 0, endIndex: 1 },
          at(1, "Raji\n"),
          {
            startIndex: 6,
            endIndex: 40,
            table: { tableRows: [{ tableCells: [{ content: [at(8, "Left one\n"), at(17, "Left two\n")] }, { content: [at(27, "Right\n")] }] }] },
          },
          at(40, "\n"),
        ],
      },
    };
    expect(docToBlocks(doc)?.blocks).toEqual([
      // Right before the table: Google keeps its newline.
      { text: "Raji", start: 1, end: 6, last: true },
      { text: "Left one", start: 8, end: 17, last: false },
      { text: "Left two", start: 17, end: 26, last: true },
      { text: "Right", start: 27, end: 33, last: true },
    ]);
    // Without positions it can't be edited.
    expect(docToBlocks({ body: { content: [para([run("No positions\n")])] } })).toBeNull();
  });

  test("the AI's markdown as text and styles, its heading and list markers dropped", () => {
    expect(styledParagraphs("- Led **design systems** at *Acme*, see [work](https://w.co)\n\\_x\\_")).toEqual({
      text: "Led design systems at Acme, see work\n_x_",
      spans: [
        { start: 4, end: 18, style: { bold: true } },
        { start: 22, end: 26, style: { italic: true } },
        { start: 32, end: 36, style: { link: { url: "https://w.co" } } },
      ],
    });
  });

  const blocks = [
    { text: "Raji", start: 1, end: 6, last: false },
    { text: "Left one", start: 8, end: 17, last: false },
    { text: "Left two", start: 17, end: 26, last: true },
  ];

  test("underscores inside a word, and escaped markers, aren't styles", () => {
    expect(styledParagraphs("see file_name_here and 2\\*3\\*4")).toEqual({ text: "see file_name_here and 2*3*4", spans: [] });
  });

  test("a rewrite replaces the text, keeping the paragraph, with only its own styles", () => {
    expect(editRequests(blocks, [{ type: "replace", block: 2, markdown: "**New** one" }])).toEqual([
      { deleteContentRange: { range: { startIndex: 8, endIndex: 16 } } },
      { insertText: { location: { index: 8 }, text: "New one" } },
      { updateTextStyle: { range: { startIndex: 8, endIndex: 15 }, textStyle: {}, fields: "bold,italic,strikethrough,link" } },
      { updateTextStyle: { range: { startIndex: 8, endIndex: 11 }, textStyle: { bold: true }, fields: "bold" } },
    ]);
  });

  test("an insert after a block starts a new paragraph at its end; at the top, before the first", () => {
    expect(editRequests(blocks, [{ type: "insert", after: 1, markdown: "Lagos" }])[0]).toEqual({
      insertText: { location: { index: 5 }, text: "\nLagos" },
    });
    expect(editRequests(blocks, [{ type: "insert", after: 0, markdown: "Top" }])[0]).toEqual({
      insertText: { location: { index: 1 }, text: "Top\n" },
    });
  });

  test("a delete takes the paragraph; the last in its cell takes the newline before it instead", () => {
    expect(editRequests(blocks, [{ type: "delete", block: 2 }])).toEqual([
      { deleteContentRange: { range: { startIndex: 8, endIndex: 17 } } },
    ]);
    expect(editRequests(blocks, [{ type: "delete", block: 3 }])).toEqual([
      { deleteContentRange: { range: { startIndex: 16, endIndex: 25 } } },
    ]);
  });

  test("several inserts at the same spot land in the order written", () => {
    const requests = editRequests(blocks, [
      { type: "insert", after: 1, markdown: "A" },
      { type: "insert", after: 1, markdown: "B" },
    ]);
    const inserts = requests.filter((r) => "insertText" in r) as { insertText: { text: string } }[];
    // B goes in first, then A in front of it: the doc reads block 1, A, B.
    expect(inserts.map((r) => r.insertText.text)).toEqual(["\nB", "\nA"]);
  });

  test("a blank doc takes an insert at its start", () => {
    expect(editRequests([], [{ type: "insert", after: 0, markdown: "Hello" }])[0]).toEqual({
      insertText: { location: { index: 1 }, text: "Hello\n" },
    });
  });

  test("a paragraph right before a table keeps its newline: Google won't delete it", () => {
    const doc: GoogleDoc = {
      body: {
        content: [
          at(1, "Intro\n"),
          at(7, "Before table\n"),
          { startIndex: 20, endIndex: 30, table: { tableRows: [{ tableCells: [{ content: [at(22, "Cell\n")] }] }] } },
        ],
      },
    };
    expect(docToBlocks(doc)?.blocks.map((b) => b.last)).toEqual([false, true, true]);
  });

  test("edits run from the end of the doc back, so earlier positions hold", () => {
    const requests = editRequests(blocks, [
      { type: "replace", block: 1, markdown: "A" },
      { type: "delete", block: 2 },
    ]);
    expect(requests[0]).toEqual({ deleteContentRange: { range: { startIndex: 8, endIndex: 17 } } });
    expect(requests[1]).toEqual({ deleteContentRange: { range: { startIndex: 1, endIndex: 5 } } });
  });
});
