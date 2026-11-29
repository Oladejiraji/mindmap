import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { modules } from "./test.setup";
import { plainText, snippet } from "./lib/search";

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const pricing = await ctx.db.insert("threads", { userId: "alice", name: "Self-serve pricing" });
    const trip = await ctx.db.insert("threads", { userId: "alice", name: "Japan trip" });
    const root = await ctx.db.insert("nodes", {
      userId: "alice",
      threadId: pricing,
      parentId: null,
      title: "Self-serve pricing",
      content: "## Plans\n\nTeam is **$24** per user a month.",
    });
    await ctx.db.insert("nodes", { userId: "alice", threadId: pricing, parentId: root, title: "Team seats" });
    await ctx.db.insert("nodes", {
      userId: "alice",
      threadId: trip,
      parentId: null,
      title: "Japan trip",
      content: "Book the team dinner in Kyoto.",
    });
    await ctx.db.insert("threads", { userId: "bob", name: "Bob's team" });
    return { pricing, trip };
  });
  return { t, ...ids, alice: t.withIdentity({ subject: "alice" }), bob: t.withIdentity({ subject: "bob" }) };
}

describe("search", () => {
  test("finds nodes by title and by document, titles first, with their project", async () => {
    const { alice } = await setup();
    const { nodes } = await alice.query(api.search.search, { query: "team" });
    expect(nodes.map((n) => n.title)).toEqual(["Team seats", "Self-serve pricing", "Japan trip"]);
    expect(nodes[1]).toMatchObject({ project: "Self-serve pricing", snippet: "Plans Team is $24 per user a month." });
    expect(nodes[0].snippet).toBeNull();
  });

  test("ranks the project you're in first", async () => {
    const { alice, trip } = await setup();
    const { nodes } = await alice.query(api.search.search, { query: "team", threadId: trip });
    expect(nodes[0].title).toBe("Japan trip");
  });

  test("matches the last word as you type it", async () => {
    const { alice } = await setup();
    const { projects } = await alice.query(api.search.search, { query: "pric" });
    expect(projects.map((p) => p.name)).toEqual(["Self-serve pricing"]);
  });

  test("never returns someone else's nodes or projects", async () => {
    const { bob } = await setup();
    const result = await bob.query(api.search.search, { query: "team" });
    expect(result.nodes).toEqual([]);
    expect(result.projects.map((p) => p.name)).toEqual(["Bob's team"]);
  });

  test("an empty search finds nothing", async () => {
    const { alice } = await setup();
    expect(await alice.query(api.search.search, { query: "  " })).toEqual({ nodes: [], projects: [] });
  });

  test("needs you to be signed in", async () => {
    const { t } = await setup();
    await expect(t.query(api.search.search, { query: "team" })).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  });
});

describe("snippet", () => {
  test("strips markdown to one line", () => {
    expect(plainText("# Title\n\n- **bold** and [a link](https://x.y)\n\n| a | b |\n| --- | --- |")).toBe(
      "Title bold and a link a b",
    );
  });

  test("starts a little before the first word found, at a word boundary", () => {
    const long = `${"word ".repeat(40)}the needle is here ${"after ".repeat(40)}`;
    const cut = snippet(long, "needle");
    expect(cut.startsWith("…")).toBe(true);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).toContain("the needle is here");
    expect(cut.split("needle")[0].length).toBeLessThanOrEqual(42);
  });

  test("is the start of the document when no word is found", () => {
    expect(snippet("Short document.", "zzz")).toBe("Short document.");
  });
});
