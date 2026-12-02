import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { plainText, snippet } from "./lib/search";
import { NOT_FOUND, newNode, newProject, setup, UNAUTHORIZED } from "./test.helpers";

async function seeded() {
  const users = setup();
  const { alice, bob } = users;
  const pricing = await newProject(alice, "Self-serve pricing");
  const trip = await newProject(alice, "Japan trip");
  const plans = await newNode(alice, pricing.projectId, "document", "Plans");
  await alice.mutation(api.documents.save, { nodeId: plans, content: "## Plans\n\nTeam is **$24** per user a month." });
  await newNode(alice, pricing.projectId, "chat", "Team seats");
  const kyoto = await newNode(alice, trip.projectId, "document", "Kyoto");
  await alice.mutation(api.documents.save, { nodeId: kyoto, content: "Book the team dinner in Kyoto." });
  await newProject(bob, "Bob's team");
  return { ...users, pricing: pricing.projectId, trip: trip.projectId, plans, kyoto };
}

describe("search", () => {
  test("finds nodes by title and by document, titles first, with their project", async () => {
    const { alice } = await seeded();
    const { nodes } = await alice.query(api.search.search, { query: "team" });
    expect(nodes.map((n) => n.title)).toEqual(["Team seats", "Plans", "Kyoto"]);
    expect(nodes[1]).toMatchObject({
      type: "document",
      project: "Self-serve pricing",
      snippet: "Plans Team is $24 per user a month.",
    });
    expect(nodes[0].snippet).toBeNull();
  });

  test("ranks the project you're in first", async () => {
    const { alice, trip } = await seeded();
    const { nodes } = await alice.query(api.search.search, { query: "team", projectId: trip });
    expect(nodes[0].title).toBe("Kyoto");
  });

  test("a title match shows its document's text", async () => {
    const { alice } = await seeded();
    const { nodes } = await alice.query(api.search.search, { query: "kyoto" });
    expect(nodes[0]).toMatchObject({ title: "Kyoto", snippet: "Book the team dinner in Kyoto." });
  });

  test("leaves out deleted nodes, and nodes of deleted projects", async () => {
    const { alice, kyoto, pricing } = await seeded();
    await alice.mutation(api.nodes.remove, { nodeIds: [kyoto] });
    await alice.mutation(api.projects.remove, { projectId: pricing });
    expect((await alice.query(api.search.search, { query: "team" })).nodes).toEqual([]);
  });

  test("matches the last word as you type it", async () => {
    const { alice } = await seeded();
    const { projects } = await alice.query(api.search.search, { query: "pric" });
    expect(projects.map((p) => p.name)).toEqual(["Self-serve pricing"]);
  });

  test("never returns someone else's nodes or projects", async () => {
    const { bob } = await seeded();
    const result = await bob.query(api.search.search, { query: "team" });
    expect(result.nodes).toEqual([]);
    expect(result.projects.map((p) => p.name)).toEqual(["Bob's team"]);
  });

  test("an empty search finds nothing", async () => {
    const { alice } = await seeded();
    expect(await alice.query(api.search.search, { query: "  " })).toEqual({ nodes: [], projects: [] });
  });

  test("needs you to be signed in", async () => {
    const { t } = await seeded();
    await expect(t.query(api.search.search, { query: "team" })).rejects.toMatchObject(UNAUTHORIZED);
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

describe("recent", () => {
  test("lists your newest nodes of one type, the project you're in first", async () => {
    const { alice, trip } = await seeded();
    const docs = await alice.query(api.search.recent, { kind: "document", projectId: trip });
    expect(docs.map((n) => n.title)).toEqual(["Kyoto", "Plans"]);
    expect(docs[1]).toMatchObject({ type: "document", project: "Self-serve pricing", snippet: null });
    const chats = await alice.query(api.search.recent, { kind: "chat" });
    expect(chats.map((n) => n.title)).toContain("Team seats");
    expect(chats.every((n) => n.type === "chat")).toBe(true);
  });

  test("leaves out deleted nodes and other people's", async () => {
    const { alice, bob, plans } = await seeded();
    await alice.mutation(api.nodes.remove, { nodeIds: [plans] });
    const docs = await alice.query(api.search.recent, { kind: "document" });
    expect(docs.map((n) => n.title)).toEqual(["Kyoto"]);
    expect(await bob.query(api.search.recent, { kind: "document" })).toEqual([]);
  });

  test("refuses a project you can't open", async () => {
    const { bob, trip } = await seeded();
    await expect(bob.query(api.search.recent, { kind: "chat", projectId: trip })).rejects.toMatchObject(NOT_FOUND);
  });
});
