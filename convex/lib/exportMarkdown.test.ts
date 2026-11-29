import { describe, expect, test } from "vitest";
import { entriesMarkdown, nestHeadings, projectMarkdown, transcript } from "./exportMarkdown";

describe("nestHeadings", () => {
  test("moves headings so the biggest sits at the level given, leaving code alone", () => {
    expect(nestHeadings("# Plans\n\n## Team\n\n```\n# not a heading\n```", 3)).toBe(
      "### Plans\n\n#### Team\n\n```\n# not a heading\n```",
    );
  });
});

describe("entriesMarkdown", () => {
  test("titles become headings, with each body under its own", () => {
    expect(entriesMarkdown([{ title: "Plans", body: "# Tiers\n\nFree and Team" }])).toBe("# Plans\n\n## Tiers\n\nFree and Team\n");
  });

  test("a group's members sit under it", () => {
    expect(
      entriesMarkdown([{ title: "Sources", body: "", members: [{ title: "A", body: "one" }, { title: "B", body: "" }] }]),
    ).toBe("# Sources\n\n## A\n\none\n\n## B\n");
  });
});

describe("projectMarkdown", () => {
  test("the project's name, then its nodes one level down", () => {
    expect(projectMarkdown("Pricing", [{ title: "Plans", body: "Team $18" }])).toBe("# Pricing\n\n## Plans\n\nTeam $18\n");
    expect(projectMarkdown("Empty", [])).toBe("# Empty\n");
  });
});

describe("transcript", () => {
  test("labels who said each turn", () => {
    expect(
      transcript([
        { role: "user", content: "Price? " },
        { role: "assistant", content: "$18." },
      ]),
    ).toBe("**You:** Price?\n\n**Assistant:** $18.");
  });
});
