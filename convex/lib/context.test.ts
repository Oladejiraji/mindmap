import { describe, expect, test } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { newNode, newProject, setup } from "../test.helpers";
import { buildPromptContext, plainLinks, toModelInput, type PromptContext } from "./context";

/*
 * What a reply reads: everything upstream of its node, farthest first,
 * each node once, then the node's own thread.
 */

async function canvas() {
  const users = setup();
  const { alice } = users;
  const { projectId, chatId } = await newProject(alice, "Pricing");
  const doc = async (title: string, content: string) => {
    const nodeId = await newNode(alice, projectId, "document", title);
    await alice.mutation(api.documents.save, { nodeId, content });
    return nodeId;
  };
  const connect = (from: Id<"nodes">, to: Id<"nodes">) => alice.mutation(api.edges.connect, { from, to });
  const read = (nodeId: Id<"nodes">) => users.t.run((ctx) => buildPromptContext(ctx, nodeId));
  return { ...users, projectId, chatId, doc, connect, read };
}

const titles = (context: PromptContext | null) => context?.upstream.map((n) => n.title);

describe("buildPromptContext", () => {
  test("reads everything upstream, farthest first", async () => {
    const { alice, projectId, chatId, doc, connect, read } = await canvas();
    // research → summary chat → this chat, and notes → this chat
    const research = await doc("Research", "Competitors charge $20.");
    const summary = await newNode(alice, projectId, "chat", "Summary");
    await connect(research, summary);
    await connect(summary, chatId);
    await connect(await doc("Notes", "We want a Team plan."), chatId);
    expect(titles(await read(chatId))).toEqual(["Research", "Notes", "Summary"]);
  });

  test("a connected chat is read as its conversation", async () => {
    const { t, alice, projectId, chatId, connect, read } = await canvas();
    const earlier = await newNode(alice, projectId, "chat", "Earlier");
    await connect(earlier, chatId);
    await t.run(async (ctx) => {
      const chat = (await ctx.db.query("chats").withIndex("by_nodeId", (q) => q.eq("nodeId", earlier)).unique())!;
      await ctx.db.insert("messages", { projectId, chatId: chat._id, role: "user", content: "Price?", index: 0 });
      await ctx.db.insert("messages", { projectId, chatId: chat._id, role: "assistant", content: "$18.", index: 1 });
      await ctx.db.insert("messages", {
        projectId,
        chatId: chat._id,
        role: "assistant",
        content: "Oops",
        index: 2,
        interrupted: "failed",
      });
    });
    expect((await read(chatId))?.upstream[0]).toMatchObject({ type: "chat", body: "User: Price?\n\nAssistant: $18." });
  });

  test("a linked doc carries its link, so a link to it in the chat reads as that node", async () => {
    const { t, projectId, chatId, connect, read } = await canvas();
    const linked = await t.run(async (ctx) => {
      const userId = (await ctx.db.get(projectId))!.userId;
      const nodeId = await ctx.db.insert("nodes", {
        projectId,
        userId,
        title: "Resume",
        position: { x: 0, y: 0 },
        data: { type: "linkedDoc", provider: "googleDocs", externalId: "doc123" },
      });
      await ctx.db.insert("linkedDocs", { projectId, userId, nodeId, content: "Lorem ipsum.", fetchedAt: Date.now() });
      return nodeId;
    });
    await connect(linked, chatId);
    const context = await read(chatId);
    expect(context?.upstream[0]).toMatchObject({ url: "https://docs.google.com/document/d/doc123/edit" });
    expect(toModelInput(context!).system).toContain(
      '<node id="n1" type="linkedDoc" title="Resume" url="https://docs.google.com/document/d/doc123/edit" editable="false">',
    );
  });

  test("a connected group is read as its members, not what's connected into them", async () => {
    const { alice, projectId, chatId, doc, connect, read } = await canvas();
    const a = await doc("A", "one");
    const b = await doc("B", "two");
    const memberChat = await newNode(alice, projectId, "chat", "Member chat");
    await connect(await doc("Outside", "not read"), memberChat);
    const groupId = await alice.mutation(api.groups.create, { nodeIds: [a, b, memberChat] });
    await connect(groupId, chatId);
    expect(titles(await read(chatId))?.sort()).toEqual(["A", "B", "Member chat"]);
  });

  test("leaves out deleted nodes and removed connections", async () => {
    const { alice, chatId, doc, connect, read } = await canvas();
    const gone = await doc("Gone", "x");
    await connect(gone, chatId);
    await alice.mutation(api.nodes.remove, { nodeIds: [gone] });
    const cut = await connect(await doc("Cut", "y"), chatId);
    await alice.mutation(api.edges.disconnect, { edgeId: cut });
    expect(titles(await read(chatId))).toEqual([]);
  });

  test("a node reached two ways is read once", async () => {
    const { alice, projectId, chatId, doc, connect, read } = await canvas();
    const source = await doc("Source", "x");
    const left = await newNode(alice, projectId, "chat", "Left");
    const right = await newNode(alice, projectId, "chat", "Right");
    await connect(source, left);
    await connect(source, right);
    await connect(left, chatId);
    await connect(right, chatId);
    expect(titles(await read(chatId))?.filter((t) => t === "Source")).toHaveLength(1);
  });
});

describe("toModelInput", () => {
  const context = (upstream: PromptContext["upstream"], leftOut = 0): PromptContext => ({
    node: { nodeId: "n" as Id<"nodes">, title: "Chat", type: "chat" },
    upstream,
    leftOut,
    messages: [
      { role: "user", content: "Hi" },
      { role: "user", content: "Again" },
    ],
  });
  const withNote = (): PromptContext => ({
    ...context([]),
    messages: [
      { role: "user", content: "Price?" },
      { role: "assistant", content: "$18.", suggestion: { reason: "Records the price", state: "rejected" } },
    ],
  });

  test("puts upstream nodes in the system prompt, and joins turns from the same side", () => {
    const input = toModelInput(
      context([{ handle: "n1", nodeId: "d" as Id<"nodes">, type: "document", title: 'Plans "v2"', body: "Team $24", version: 1 }]),
    );
    expect(input.system).toContain(
      '<node id="n1" type="document" title="Plans &quot;v2&quot;">\n<block n="1">\nTeam $24\n</block>\n</node>',
    );
    expect(input.messages).toEqual([{ role: "user", content: "Hi\n\nAgain" }]);
  });

  test("with nothing connected, there's no upstream block", () => {
    expect(toModelInput(context([])).system).not.toContain("</upstream>");
  });

  test("an earlier reply's suggestion comes with what became of it", () => {
    expect(toModelInput(withNote()).messages[1].content).toBe(
      '$18.\n\n<suggestion outcome="rejected">Records the price</suggestion>',
    );
  });

  test("a waiting suggestion goes after the thread, in `current`", () => {
    const input = toModelInput({ ...context([]), waiting: { reason: "Adds a plan doc", changes: ['new document new1: "Plan"'] } });
    expect(input.current).toContain('<waiting_suggestion reason="Adds a plan doc">\nnew document new1: "Plan"');
    // Otherwise just today's date.
    expect(toModelInput(context([]), new Date("2026-12-07T12:00:00Z")).current).toBe("<today>Monday, December 7, 2026</today>");
  });

  test("says when nodes were left out to fit", () => {
    expect(toModelInput(context([], 3)).system).toContain("3 of the farthest connected nodes were left out");
  });
});

describe("plainLinks", () => {
  test("turns markdown links into plain URLs, which Anthropic can read", () => {
    const url = "https://job-boards.greenhouse.io/anthropic/jobs/5428124008";
    expect(plainLinks(`[${url}](${url})`)).toBe(url);
    expect(plainLinks(`See [the posting](${url}) and [](https://a.co/b).`)).toBe(`See the posting ${url} and https://a.co/b.`);
    expect(plainLinks("No [links](here) or [notes] at all")).toBe("No [links](here) or [notes] at all");
  });

  test("reads a link whose label the editor escaped as the link alone", () => {
    const url = "https://docs.google.com/document/d/1Zx_80/edit?tab=t.0#heading=h.y7";
    expect(plainLinks(`[${url.replace("_", "\\_")}](${url})`)).toBe(url);
  });
});
