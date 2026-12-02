import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { buildPromptContext, toModelInput } from "./lib/context";
import { googleDocs, NOT_PUBLIC, titleOf, withoutImages } from "./lib/integrations/googleDocs";
import { parseLink } from "./lib/integrations";
import { refreshUpstream } from "./linkedDocs";
import { newProject, NOT_FOUND, setup } from "./test.helpers";

/*
 * Linked docs: a public Google Doc pasted as a link becomes a read-only
 * node with its markdown; a doc that can't be read makes nothing; a reply
 * reads the latest copy. Google is stubbed: `docs` is what it serves.
 */

const DOC_ID = "1xzMHo32NmQ4-YoBxu5t6QAUJOBPdcaeXDaLBj3-4z1w";
const LINK = `https://docs.google.com/document/d/${DOC_ID}/edit?tab=t.0`;

/** What the stubbed Google serves for each doc id: markdown (public), "private", or missing (404). */
let docs: Record<string, { title: string; content: string } | "private">;
const fetchStub = vi.fn(async (input: string | URL | Request) => {
  const id = /\/d\/([\w-]+)\/export/.exec(String(input))?.[1] ?? "";
  const doc = docs[id];
  if (!doc) return new Response("Not found", { status: 404 });
  if (doc === "private") return new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } });
  return new Response(doc.content, {
    headers: {
      "content-type": "text/x-markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${doc.title}.md"; filename*=UTF-8''${encodeURIComponent(doc.title)}.md`,
    },
  });
});

beforeEach(() => {
  docs = { [DOC_ID]: { title: "Resume", content: "# Raji\n\nFrontend engineer." } };
  fetchStub.mockClear();
  vi.stubGlobal("fetch", fetchStub);
});
afterEach(() => vi.unstubAllGlobals());

describe("links", () => {
  test("knows a Google Doc link, with or without its tab or account part", () => {
    expect(parseLink(LINK)).toEqual({ provider: "googleDocs", externalId: DOC_ID });
    expect(parseLink(`  https://docs.google.com/document/u/1/d/${DOC_ID}/  `)?.externalId).toBe(DOC_ID);
    expect(parseLink(`https://docs.google.com/spreadsheets/d/${DOC_ID}/edit`)).toBeNull();
    expect(parseLink(`see ${LINK}`)).toBeNull();
  });

  test("reads the title from the download's name, and drops embedded images", () => {
    expect(titleOf(`attachment; filename="x.md"; filename*=UTF-8''My%20CV%20%E2%80%94%202026.md`)).toBe("My CV — 2026");
    expect(titleOf(null)).toBeNull();
    expect(withoutImages("Hi\n\n![][image1]\n\n[image1]: <data:image/png;base64,AAAA>\n").trim()).toBe("Hi");
  });

  test("a doc that isn't public, or doesn't exist, says so", async () => {
    docs = { [DOC_ID]: "private" };
    // Not connected (no token to ask for): connecting would read it.
    expect(await googleDocs.fetch(DOC_ID)).toEqual({
      ok: false,
      problem: NOT_PUBLIC,
      needs: { service: "google", reason: "connect" },
    });
    expect(await googleDocs.fetch("x".repeat(30))).toMatchObject({ ok: false, problem: expect.stringMatching(/Couldn't find/) });
  });
});

describe("adding a linked doc", () => {
  test("pasted on the canvas: a node with the doc's title and markdown", async () => {
    const { alice } = setup();
    const { projectId } = await newProject(alice);
    const added = await alice.action(api.linkedDocs.add, { projectId, url: LINK, position: { x: 10, y: 20 } });
    expect(added).toMatchObject({ title: "Resume" });
    const node = (await alice.query(api.nodes.list, { projectId })).find((n) => n._id === added.nodeId)!;
    expect(node).toMatchObject({
      title: "Resume",
      position: { x: 10, y: 20 },
      data: { type: "linkedDoc", provider: "googleDocs", externalId: DOC_ID },
    });
    expect(await alice.query(api.linkedDocs.get, { nodeId: added.nodeId })).toMatchObject({
      content: "# Raji\n\nFrontend engineer.",
      problem: null,
    });
  });

  test("attached in a chat's composer: beside the chat, connected in, and read as itself", async () => {
    const { t, alice } = setup();
    const { projectId, chatId } = await newProject(alice);
    const { nodeId } = await alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: chatId });
    const edges = await alice.query(api.edges.list, { projectId });
    expect(edges.map((e) => [e.from, e.to])).toEqual([[nodeId, chatId]]);
    const input = toModelInput((await t.run((ctx) => buildPromptContext(ctx, chatId)))!);
    expect(input.system).toContain('type="linkedDoc" title="Resume"');
    expect(input.system).toContain("Frontend engineer.");
  });

  test("a link that can't be found makes no node (a private one waits: connections.test)", async () => {
    const { alice } = setup();
    const { projectId } = await newProject(alice);
    docs = {};
    await expect(alice.action(api.linkedDocs.add, { projectId, url: LINK, position: { x: 0, y: 0 } })).rejects.toThrow(
      /Couldn't find/,
    );
    await expect(
      alice.action(api.linkedDocs.add, { projectId, url: "https://example.com", position: { x: 0, y: 0 } }),
    ).rejects.toThrow(/isn't a link/);
    expect((await alice.query(api.nodes.list, { projectId })).map((n) => n.data.type)).toEqual(["chat"]);
  });

  test("not into someone else's project, and Google isn't asked", async () => {
    const { alice, bob } = setup();
    const { projectId } = await newProject(alice);
    await expect(bob.action(api.linkedDocs.add, { projectId, url: LINK, position: { x: 0, y: 0 } })).rejects.toMatchObject(
      NOT_FOUND,
    );
    const theirs = await newProject(bob);
    await expect(
      alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: theirs.chatId }),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(fetchStub).toHaveBeenCalledTimes(1); // Only Alice's own project got as far as fetching.
  });
});

describe("keeping it current", () => {
  async function linked() {
    const users = setup();
    const { projectId, chatId } = await newProject(users.alice);
    const { nodeId } = await users.alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: chatId });
    return { ...users, projectId, chatId, nodeId };
  }

  test("refresh fetches the latest; a failure keeps the copy and says why", async () => {
    const { alice, bob, nodeId } = await linked();
    docs[DOC_ID] = { title: "Resume", content: "# Raji\n\nSenior frontend engineer." };
    await alice.action(api.linkedDocs.refresh, { nodeId });
    expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject({ content: "# Raji\n\nSenior frontend engineer." });

    docs = { [DOC_ID]: "private" };
    await alice.action(api.linkedDocs.refresh, { nodeId });
    expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject({
      content: "# Raji\n\nSenior frontend engineer.",
      problem: NOT_PUBLIC,
    });
    await expect(bob.action(api.linkedDocs.refresh, { nodeId })).rejects.toMatchObject(NOT_FOUND);
  });

  test("before a reply, stale linked docs upstream are fetched again; fresh ones aren't", async () => {
    vi.useFakeTimers();
    try {
      const { t, alice, chatId, nodeId } = await linked();
      docs[DOC_ID] = { title: "Resume", content: "Updated." };
      // Just fetched: fresh enough.
      await t.action(async (ctx) => await refreshUpstream(ctx, chatId));
      expect(fetchStub).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(61_000);
      await t.action(async (ctx) => await refreshUpstream(ctx, chatId));
      expect(fetchStub).toHaveBeenCalledTimes(2);
      expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject({ content: "Updated." });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("finding linked docs", () => {
  test("search finds one by its text, with a snippet; recent lists it with documents", async () => {
    const { alice, bob } = setup();
    const { projectId, chatId } = await newProject(alice);
    const { nodeId } = await alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: chatId });
    const { nodes } = await alice.query(api.search.search, { query: "frontend" });
    expect(nodes).toEqual([
      expect.objectContaining({
        _id: nodeId,
        type: "linkedDoc",
        data: { type: "linkedDoc", provider: "googleDocs", externalId: DOC_ID },
        snippet: expect.stringContaining("Frontend engineer"),
      }),
    ]);
    expect((await alice.query(api.search.recent, { kind: "document" })).map((n) => n._id)).toEqual([nodeId]);
    expect(await alice.query(api.search.recent, { kind: "file" })).toEqual([]);
    expect((await bob.query(api.search.search, { query: "frontend" })).nodes).toEqual([]);
  });

  test("a fetch that brings the same text only moves when it was synced", async () => {
    vi.useFakeTimers();
    try {
      const { t, alice, nodeId } = await (async () => {
        const users = setup();
        const { projectId } = await newProject(users.alice);
        const added = await users.alice.action(api.linkedDocs.add, { projectId, url: LINK, position: { x: 0, y: 0 } });
        return { ...users, nodeId: added.nodeId };
      })();
      const row = () => t.run((ctx) => ctx.db.query("linkedDocs").first());
      const before = (await row())!;
      vi.advanceTimersByTime(5_000);
      await alice.action(api.linkedDocs.refresh, { nodeId });
      const after = (await row())!;
      expect(after.content).toBe(before.content);
      expect(after.fetchedAt).toBeGreaterThan(before.fetchedAt);
    } finally {
      vi.useRealTimers();
    }
  });
});
