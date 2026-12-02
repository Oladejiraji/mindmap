import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { UnplacedOp } from "./lib/canvasOps";
import { DEFAULT_SIZES } from "./lib/nodeSizes";
import { code, newNode, newProject, NOT_FOUND, setup } from "./test.helpers";

/*
 * Suggestions end to end: saved (placed) when a reply closes, then
 * accepted in whole or part, or rejected.
 */

async function project() {
  const users = setup();
  const { t, alice } = users;
  const { projectId, chatId } = await newProject(alice, "Pricing");
  const docId = await newNode(alice, projectId, "document", "Plans", -500);
  await alice.mutation(api.documents.save, { nodeId: docId, content: "Free\n\nTeam $24" });
  await alice.mutation(api.edges.connect, { from: docId, to: chatId });

  /** A reply in the chat that suggested `ops`, as the reply job would close it. */
  const suggest = async (ops: UnplacedOp[], reason = "Records the price") => {
    const messageId = await t.run(async (ctx) => {
      const chat = (await ctx.db.query("chats").withIndex("by_nodeId", (q) => q.eq("nodeId", chatId)).unique())!;
      return await ctx.db.insert("messages", {
        projectId,
        chatId: chat._id,
        role: "assistant",
        content: "",
        index: 0,
        isStreaming: true,
      });
    });
    await t.mutation(internal.messages.finishStreamingMessage, {
      messageId,
      content: "Here's a change.",
      suggestion: { reason, ops },
    });
    const views = await alice.query(api.suggestions.listByNode, { nodeId: chatId });
    return views.at(-1)!._id;
  };
  const nodesNamed = async (title: string) =>
    (await alice.query(api.nodes.list, { projectId })).filter((n) => n.title === title);
  return { ...users, projectId, chatId, docId, suggest, nodesNamed };
}

const priceEdit = (docId: Id<"nodes">, baseVersion = 1): UnplacedOp => ({
  op: "editDocument",
  nodeId: docId,
  baseVersion,
  edits: [{ type: "replace", block: 2, markdown: "Team $18" }],
});

describe("a suggestion", () => {
  test("is saved with its new nodes placed beside the chat: what it reads to the left, the rest to the right", async () => {
    const { alice, projectId, chatId, suggest } = await project();
    await suggest([
      { op: "create", ref: "d", type: "document", title: "Decision", content: "We pick $18" },
      { op: "create", ref: "c", type: "chat", title: "Annual billing", content: "" },
      { op: "connect", from: { ref: "d" }, to: { node: chatId } },
    ]);
    const [pending] = await alice.query(api.suggestions.pendingByProject, { projectId });
    const [decision, annual] = pending.creates;
    expect(decision.position.x + DEFAULT_SIZES.document.width).toBeLessThan(0);
    expect(annual.position.x).toBeGreaterThan(DEFAULT_SIZES.chat.width);
  });

  test("replaces the one still waiting in the same thread", async () => {
    const { alice, chatId, docId, suggest } = await project();
    await suggest([priceEdit(docId)], "First");
    await suggest([priceEdit(docId)], "Second");
    const views = await alice.query(api.suggestions.listByNode, { nodeId: chatId });
    expect(views.map((v) => [v.reason, v.state])).toEqual([
      ["First", "superseded"],
      ["Second", "pending"],
    ]);
  });

  test("describes its changes for the chat, a new node's connection to it as part of the node", async () => {
    const { alice, chatId, docId, suggest } = await project();
    await suggest([
      { op: "create", ref: "d", type: "document", title: "Decision", content: "" },
      { op: "connect", from: { ref: "d" }, to: { node: chatId } },
      { op: "create", ref: "c", type: "chat", title: "Annual billing", content: "" },
      { op: "connect", from: { node: chatId }, to: { ref: "c" } },
      { op: "connect", from: { node: docId }, to: { ref: "c" } },
      priceEdit(docId),
    ]);
    const [view] = await alice.query(api.suggestions.listByNode, { nodeId: chatId });
    expect(view.changes).toEqual([
      { index: 0, kind: "create", type: "document", title: "Decision", linked: "readsIt" },
      { index: 2, kind: "create", type: "chat", title: "Annual billing", linked: "readsChat" },
      // Not to this chat: a change of its own.
      { index: 4, kind: "connect", from: "Plans", to: "Annual billing" },
      { index: 5, kind: "edit", title: "Plans", changes: [{ type: "replace", before: "Team $24", after: "Team $18" }] },
    ]);
  });
});

describe("accept", () => {
  test("applies every change in one go, and says what it did for undo", async () => {
    const { alice, projectId, chatId, docId, suggest, nodesNamed } = await project();
    const suggestionId = await suggest([
      { op: "create", ref: "d", type: "document", title: "Decision", content: "We pick $18" },
      { op: "connect", from: { ref: "d" }, to: { node: chatId } },
      priceEdit(docId),
    ]);
    const accepted = await alice.mutation(api.suggestions.accept, { suggestionId });

    const [decision] = await nodesNamed("Decision");
    expect(accepted).toMatchObject({ created: [decision._id], documents: [{ nodeId: docId, before: "Free\n\nTeam $24", after: "Free\n\nTeam $18" }] });
    expect(await alice.query(api.documents.get, { nodeId: decision._id })).toMatchObject({ content: "We pick $18" });
    expect(await alice.query(api.documents.get, { nodeId: docId })).toEqual({ content: "Free\n\nTeam $18", version: 2 });
    const edges = await alice.query(api.edges.list, { projectId });
    expect(edges.some((e) => e.from === decision._id && e.to === chatId)).toBe(true);
    expect((await alice.query(api.suggestions.listByNode, { nodeId: chatId }))[0].state).toBe("accepted");
  });

  test("skipping a new node skips its connections too, counted as the user saw them", async () => {
    const { alice, projectId, chatId, suggest, nodesNamed } = await project();
    const suggestionId = await suggest([
      { op: "create", ref: "d", type: "document", title: "Decision", content: "" },
      { op: "connect", from: { ref: "d" }, to: { node: chatId } },
      { op: "create", ref: "c", type: "chat", title: "Annual", content: "" },
    ]);
    await alice.mutation(api.suggestions.accept, { suggestionId, skip: [0] });
    expect(await nodesNamed("Decision")).toEqual([]);
    expect(await nodesNamed("Annual")).toHaveLength(1);
    expect(await alice.query(api.edges.list, { projectId })).toHaveLength(1);
    expect((await alice.query(api.suggestions.listByNode, { nodeId: chatId }))[0].kept).toEqual({ count: 1, of: 2 });
  });

  test("an edit to a document that changed since is out of date, and can't be accepted", async () => {
    const { alice, chatId, docId, suggest } = await project();
    const suggestionId = await suggest([priceEdit(docId)]);
    await alice.mutation(api.documents.save, { nodeId: docId, content: "Free\n\nTeam $30" });
    expect((await alice.query(api.suggestions.listByNode, { nodeId: chatId }))[0].state).toBe("out_of_date");
    await expect(alice.mutation(api.suggestions.accept, { suggestionId })).rejects.toMatchObject(code("OUT_OF_DATE"));
  });

  test("leaving every change out is refused: reject instead", async () => {
    const { alice, docId, suggest } = await project();
    const suggestionId = await suggest([priceEdit(docId)]);
    await expect(alice.mutation(api.suggestions.accept, { suggestionId, skip: [0] })).rejects.toThrow("reject");
  });

  test("a connection that would now make a loop is left out, the rest still applies", async () => {
    const { alice, projectId, chatId, suggest, nodesNamed } = await project();
    const other = await newNode(alice, projectId, "chat", "Other");
    const suggestionId = await suggest([
      { op: "connect", from: { node: other }, to: { node: chatId } },
      { op: "create", ref: "x", type: "document", title: "Kept", content: "" },
    ]);
    await alice.mutation(api.edges.connect, { from: chatId, to: other });
    await alice.mutation(api.suggestions.accept, { suggestionId });
    expect(await nodesNamed("Kept")).toHaveLength(1);
    const edges = await alice.query(api.edges.list, { projectId });
    expect(edges.some((e) => e.from === other && e.to === chatId)).toBe(false);
  });
});

describe("reject, and access", () => {
  test("reject marks it, and it can't be answered twice", async () => {
    const { alice, chatId, docId, suggest } = await project();
    const suggestionId = await suggest([priceEdit(docId)]);
    await alice.mutation(api.suggestions.reject, { suggestionId });
    expect((await alice.query(api.suggestions.listByNode, { nodeId: chatId }))[0].state).toBe("rejected");
    await expect(alice.mutation(api.suggestions.accept, { suggestionId })).rejects.toThrow("already answered");
  });

  test("someone else can't see, accept or reject it", async () => {
    const { bob, projectId, chatId, docId, suggest } = await project();
    const suggestionId = await suggest([priceEdit(docId)]);
    await expect(bob.query(api.suggestions.listByNode, { nodeId: chatId })).rejects.toMatchObject(NOT_FOUND);
    await expect(bob.query(api.suggestions.pendingByProject, { projectId })).rejects.toMatchObject(NOT_FOUND);
    await expect(bob.mutation(api.suggestions.accept, { suggestionId })).rejects.toMatchObject(NOT_FOUND);
    await expect(bob.mutation(api.suggestions.reject, { suggestionId })).rejects.toMatchObject(NOT_FOUND);
  });
});
