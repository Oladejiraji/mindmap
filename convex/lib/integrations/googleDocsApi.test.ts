import { describe, expect, test } from "vitest";
import { docToMarkdown, type GoogleDoc } from "./googleDocsApi";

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
