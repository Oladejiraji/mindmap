import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { afterEach, describe, expect, test, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { modules } from "./test.setup";

/*
 * The model is a stand-in, so these run the real reply job (stream, save,
 * close) without calling Anthropic. `model` is what the next call gets.
 */
let model: MockLanguageModelV3;
vi.mock("@ai-sdk/anthropic", async (importOriginal) => {
  // The real tools (web_fetch is Anthropic's), on the stand-in model.
  const { anthropic } = await importOriginal<typeof import("@ai-sdk/anthropic")>();
  return { anthropic: Object.assign(() => model, { tools: anthropic.tools }) };
});

/** What a model's stream carries (the provider package isn't a direct dependency). */
type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer P> ? P : never;

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/** A model that streams `words`, `delayMs` apart, and names chats "Pricing Strategy". */
function replying(words: string[], delayMs = 0) {
  return streaming(
    [
      { type: "text-start", id: "t" },
      ...words.map((w) => ({ type: "text-delta" as const, id: "t", delta: w })),
      { type: "text-end", id: "t" },
    ],
    delayMs,
  );
}

/** A model that streams `parts`, `delayMs` apart, and names chats "Pricing Strategy". */
function streaming(parts: StreamPart[], delayMs = 0) {
  const chunks: StreamPart[] = [
    { type: "stream-start", warnings: [] },
    ...parts,
    { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
  ];
  return new MockLanguageModelV3({
    // Without a delay, a plain stream: simulateReadableStream waits on
    // timers, which are fake in most of these tests.
    doStream: async () => ({
      stream: delayMs
        ? simulateReadableStream({ chunks, chunkDelayInMs: delayMs })
        : new ReadableStream({
            start(controller) {
              for (const chunk of chunks) controller.enqueue(chunk);
              controller.close();
            },
          }),
    }),
    doGenerate: async () => ({
      content: [{ type: "text", text: "Pricing Strategy" }],
      finishReason: { unified: "stop", raw: undefined },
      usage,
      warnings: [],
    }),
  });
}

const failing = () =>
  new MockLanguageModelV3({
    doStream: async () => {
      throw new Error("Overloaded");
    },
  });

const NOT_FOUND = { data: { code: "NOT_FOUND" } };
const UNAUTHORIZED = { data: { code: "UNAUTHORIZED" } };
const IN_PROGRESS = { data: { code: "REPLY_IN_PROGRESS" } };
const NOTHING_TO_RETRY = { data: { code: "NOTHING_TO_RETRY" } };

async function setup({ title = "Untitled" } = {}) {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  const nodeId = await t.run(async (ctx) => {
    const projectId = await ctx.db.insert("projects", { userId: "alice", name: title, updatedAt: 0 });
    const nodeId = await ctx.db.insert("nodes", {
      userId: "alice",
      projectId,
      title,
      position: { x: 0, y: 0 },
      data: { type: "chat" },
    });
    await ctx.db.insert("chats", { projectId, nodeId });
    return nodeId;
  });
  const messages = () =>
    t.run(async (ctx) => {
      const chat = await ctx.db.query("chats").withIndex("by_nodeId", (q) => q.eq("nodeId", nodeId)).first();
      if (!chat) return [];
      return await ctx.db.query("messages").withIndex("by_chatId_and_index", (q) => q.eq("chatId", chat._id)).collect();
    });
  /** Runs the reply job send or retry scheduled (not the timeout, minutes later). */
  const runReply = async () => {
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
  };
  return { t, nodeId, messages, runReply, alice: t.withIdentity({ subject: "alice" }), bob: t.withIdentity({ subject: "bob" }) };
}

// Scheduled functions run on timers: fake ones keep the reply job from
// starting until a test runs it.
afterEach(() => {
  vi.useRealTimers();
});

describe("send", () => {
  test("saves the message and an empty reply right away, then the reply is written", async () => {
    vi.useFakeTimers();
    model = replying(["Start ", "with ", "costs."]);
    const { alice, nodeId, messages, runReply, t } = await setup();

    await alice.mutation(api.chat.send, { nodeId, content: "  How should we price?  " });
    expect(await messages()).toMatchObject([
      { role: "user", content: "How should we price?", index: 0 },
      { role: "assistant", content: "", index: 1, isStreaming: true },
    ]);

    await runReply();
    const [, reply] = await messages();
    expect(reply).toMatchObject({ content: "Start with costs.", isStreaming: false });
    expect(reply.interrupted).toBeUndefined();
    // The first message names the untitled node, and the project with it.
    const node = await t.run((ctx) => ctx.db.get(nodeId));
    expect(node?.title).toBe("Pricing Strategy");
    expect((await t.run((ctx) => ctx.db.get(node!.projectId)))?.name).toBe("Pricing Strategy");
  });

  test("leaves a named node's title alone", async () => {
    vi.useFakeTimers();
    model = replying(["Sure."]);
    const { alice, nodeId, runReply, t } = await setup({ title: "Pricing" });
    await alice.mutation(api.chat.send, { nodeId, content: "Hi" });
    await runReply();
    expect((await t.run((ctx) => ctx.db.get(nodeId)))?.title).toBe("Pricing");
  });

  test("is refused while a reply is being written, and saves nothing", async () => {
    vi.useFakeTimers();
    const { alice, nodeId, messages } = await setup();
    await alice.mutation(api.chat.send, { nodeId, content: "First" });
    await expect(alice.mutation(api.chat.send, { nodeId, content: "Second" })).rejects.toMatchObject(IN_PROGRESS);
    expect(await messages()).toHaveLength(2);
  });

  test("only someone who can open the project can send, retry or stop", async () => {
    vi.useFakeTimers();
    const { t, bob, nodeId, messages } = await setup();
    await expect(bob.mutation(api.chat.send, { nodeId, content: "Hi" })).rejects.toMatchObject(NOT_FOUND);
    await expect(t.mutation(api.chat.send, { nodeId, content: "Hi" })).rejects.toMatchObject(UNAUTHORIZED);
    await expect(bob.mutation(api.chat.retry, { nodeId })).rejects.toMatchObject(NOT_FOUND);
    await expect(bob.mutation(api.chat.stop, { nodeId })).rejects.toMatchObject(NOT_FOUND);
    expect(await messages()).toEqual([]);
  });
});

describe("a failed reply", () => {
  test("is marked failed, and retry writes a new reply after it", async () => {
    vi.useFakeTimers();
    model = failing();
    const { alice, nodeId, messages, runReply } = await setup({ title: "Pricing" });
    await alice.mutation(api.chat.send, { nodeId, content: "How should we price?" });
    await runReply();
    expect((await messages())[1]).toMatchObject({ content: "", isStreaming: false, interrupted: "failed" });

    model = replying(["Start ", "with ", "costs."]);
    await alice.mutation(api.chat.retry, { nodeId });
    await runReply();
    expect(await messages()).toMatchObject([
      { role: "user" },
      { role: "assistant", interrupted: "failed" },
      { role: "assistant", content: "Start with costs.", isStreaming: false },
    ]);
    // The retry read the question once, and not the failed reply.
    const prompt = model.doStreamCalls[0].prompt.filter((m) => m.role !== "system");
    expect(prompt).toMatchObject([
      { role: "user", content: [{ type: "text", text: "How should we price?" }, { type: "text", text: expect.stringMatching(/^<today>/) }] },
    ]);
  });

  test("retry is refused unless the last reply failed", async () => {
    vi.useFakeTimers();
    model = replying(["Fine."]);
    const { alice, nodeId, runReply } = await setup({ title: "Pricing" });
    await expect(alice.mutation(api.chat.retry, { nodeId })).rejects.toMatchObject(NOTHING_TO_RETRY);
    await alice.mutation(api.chat.send, { nodeId, content: "Hi" });
    await expect(alice.mutation(api.chat.retry, { nodeId })).rejects.toMatchObject(IN_PROGRESS);
    await runReply();
    await expect(alice.mutation(api.chat.retry, { nodeId })).rejects.toMatchObject(NOTHING_TO_RETRY);
  });

  test("a reply the job never closed fails at the timeout, freeing the chat", async () => {
    vi.useFakeTimers();
    const { t, alice, nodeId, messages } = await setup({ title: "Pricing" });
    await alice.mutation(api.chat.send, { nodeId, content: "Hi" });
    const [, reply] = await messages();
    await t.mutation(internal.messages.expireReply, { messageId: reply._id });
    expect((await messages())[1]).toMatchObject({ isStreaming: false, interrupted: "failed" });
    await expect(alice.mutation(api.chat.send, { nodeId, content: "Again" })).resolves.toBeNull();
  });
});

/** A text block of the reply. */
const text = (id: string, delta: string): StreamPart[] => [
  { type: "text-start", id },
  { type: "text-delta", id, delta },
  { type: "text-end", id },
];

/** Anthropic reading `url` mid-reply: the page titled `title`, or a failed read. */
const pageRead = (id: string, url: string, title: string | null): StreamPart[] => [
  { type: "tool-call", toolCallId: id, toolName: "web_fetch", input: JSON.stringify({ url }), providerExecuted: true },
  title === null
    ? { type: "tool-result", toolCallId: id, toolName: "web_fetch", isError: true, result: { type: "web_fetch_tool_result_error", errorCode: "url_not_accessible" } }
    : {
        type: "tool-result",
        toolCallId: id,
        toolName: "web_fetch",
        result: {
          type: "web_fetch_result",
          url,
          retrievedAt: null,
          content: { type: "document", title, source: { type: "text", mediaType: "text/plain", data: "Figma, 5 years." } },
        },
      },
];

describe("reading web pages", () => {
  const JOB = "https://www.jobs.example.com/designer";
  const BLOCKED = "https://blocked.example.com/post";

  test("saves the pages a reply read, and the text after a read starts a new paragraph", async () => {
    vi.useFakeTimers();
    model = streaming([
      ...text("a", "Let me read it."),
      ...pageRead("r1", JOB, "Senior Designer"),
      ...pageRead("r2", BLOCKED, null),
      ...text("b", "It wants Figma."),
    ]);
    const { alice, nodeId, messages, runReply } = await setup({ title: "Resume" });
    await alice.mutation(api.chat.send, { nodeId, content: `Read ${JOB} and ${BLOCKED}` });
    await runReply();

    const [, reply] = await messages();
    expect(reply).toMatchObject({
      content: "Let me read it.\n\nIt wants Figma.",
      pages: [{ url: JOB, title: "Senior Designer" }, { url: BLOCKED, failed: true }],
      isStreaming: false,
    });
    expect(reply.activity).toBeUndefined();
    // The model can read pages, a few at most.
    expect(model.doStreamCalls[0].tools).toContainEqual(
      expect.objectContaining({ name: "web_fetch", args: expect.objectContaining({ maxUses: 5 }) }),
    );
  });

  test("a link the model made up, which Anthropic won't open, isn't listed", async () => {
    vi.useFakeTimers();
    const MADE_UP = "https://www.jobs.example.com/guessed";
    model = streaming([
      { type: "tool-call", toolCallId: "r1", toolName: "web_fetch", input: JSON.stringify({ url: MADE_UP }), providerExecuted: true },
      { type: "tool-result", toolCallId: "r1", toolName: "web_fetch", isError: true, result: { type: "web_fetch_tool_result_error", errorCode: "url_not_in_prior_context" } },
      ...pageRead("r2", JOB, "Senior Designer"),
      ...text("a", "It wants Figma."),
    ]);
    const { alice, nodeId, messages, runReply } = await setup({ title: "Resume" });
    await alice.mutation(api.chat.send, { nodeId, content: "What does the job want?" });
    await runReply();
    expect((await messages())[1].pages).toEqual([{ url: JOB, title: "Senior Designer" }]);
  });

  test("says which page it's reading until the text goes on, and stopping clears it", async () => {
    vi.useFakeTimers();
    const { t, alice, nodeId, messages } = await setup({ title: "Resume" });
    await alice.mutation(api.chat.send, { nodeId, content: `Read ${JOB}` });
    const [, reply] = await messages();

    await t.mutation(internal.messages.startReading, { messageId: reply._id, content: "Let me read it.", url: JOB });
    expect((await messages())[1]).toMatchObject({ content: "Let me read it.", activity: { kind: "read", target: JOB } });
    await t.mutation(internal.messages.finishReading, { messageId: reply._id, page: { url: JOB, title: "Senior Designer" } });
    // Still said once the read ends, until the text goes on.
    expect((await messages())[1].activity).toEqual({ kind: "read", target: JOB });
    await t.mutation(internal.messages.patchStreamingContent, { messageId: reply._id, content: "Let me read it. It wants" });
    expect((await messages())[1].activity).toBeUndefined();
    // Read again: listed once.
    await t.mutation(internal.messages.finishReading, { messageId: reply._id, page: { url: JOB, title: "Senior Designer" } });
    expect((await messages())[1].pages).toHaveLength(1);

    await t.mutation(internal.messages.startReading, { messageId: reply._id, content: "Let me read it.", url: BLOCKED });
    await alice.mutation(api.chat.stop, { nodeId });
    expect((await messages())[1]).toMatchObject({ pages: [{ url: JOB }], isStreaming: false });
    expect((await messages())[1].activity).toBeUndefined();
  });
});

/** Anthropic searching for `query` mid-reply: the pages it found, or a failed search. */
const search = (id: string, query: string, found: { url: string; title: string }[] | null): StreamPart[] => [
  { type: "tool-call", toolCallId: id, toolName: "web_search", input: JSON.stringify({ query }), providerExecuted: true },
  found === null
    ? { type: "tool-result", toolCallId: id, toolName: "web_search", isError: true, result: { type: "web_search_tool_result_error", errorCode: "unavailable" } }
    : {
        type: "tool-result",
        toolCallId: id,
        toolName: "web_search",
        result: found.map((page) => ({ ...page, pageAge: null, encryptedContent: "x", type: "web_search_result" })),
      },
  // Every result comes through as a source too, without what was cited.
  ...(found ?? []).map((page, i): StreamPart => ({ type: "source", sourceType: "url", id: `${id}-${i}`, ...page })),
];

/** The reply's text citing `page`. */
const cite = (id: string, page: { url: string; title: string }): StreamPart => ({
  type: "source",
  sourceType: "url",
  id,
  ...page,
  providerMetadata: { anthropic: { citedText: "Remote, Lagos.", encryptedIndex: "x" } },
});

describe("searching the web", () => {
  const ROLE = { url: "https://jobs.example.com/frontend", title: "Frontend Engineer" };
  const OTHER = { url: "https://other.example.com/role", title: "Another role" };
  const toolsOf = (call = 0) => model.doStreamCalls[call].tools ?? [];

  test("saves the searches a reply made, and only the pages its text cites, once each", async () => {
    vi.useFakeTimers();
    model = streaming([
      ...text("a", "Let me look."),
      ...search("s1", "frontend roles Lagos", [ROLE, OTHER]),
      ...search("s2", "frontend roles Nairobi", null),
      ...text("b", "One fits."),
      cite("c1", ROLE),
      cite("c2", ROLE),
    ]);
    const { alice, nodeId, messages, runReply } = await setup({ title: "Job hunt" });
    await alice.mutation(api.chat.send, { nodeId, content: "Find frontend roles" });
    await runReply();

    const [, reply] = await messages();
    expect(reply).toMatchObject({
      content: "Let me look.\n\nOne fits.",
      searches: [{ query: "frontend roles Lagos" }, { query: "frontend roles Nairobi", failed: true }],
      sources: [ROLE],
      isStreaming: false,
    });
    expect(reply.activity).toBeUndefined();
    // A few searches at most.
    expect(toolsOf()).toContainEqual(expect.objectContaining({ name: "web_search", args: expect.objectContaining({ maxUses: 3 }) }));
  });

  test("citing nothing, a reply's sources are the top results of its searches", async () => {
    vi.useFakeTimers();
    const pages = Array.from({ length: 4 }, (_, i) => ({ url: `https://site${i}.example.com/`, title: `Site ${i}` }));
    model = streaming([...search("s1", "frontend roles", pages), ...text("a", "A few fit.")]);
    const { alice, nodeId, messages, runReply } = await setup({ title: "Job hunt" });
    await alice.mutation(api.chat.send, { nodeId, content: "Find roles" });
    await runReply();
    expect((await messages())[1].sources).toEqual(pages.slice(0, 3));
  });

  test("a day's searches are counted after each reply; once they're used up, replies can't search", async () => {
    vi.useFakeTimers();
    const { t, alice, nodeId, runReply } = await setup({ title: "Job hunt" });
    await t.mutation(internal.searches.spend, { userId: "alice", count: 48 });

    model = streaming([...search("s1", "frontend roles", [ROLE]), ...text("a", "Found one.")]);
    await alice.mutation(api.chat.send, { nodeId, content: "Find a role" });
    await runReply();
    // Two left: this reply could make two, and made one.
    expect(toolsOf()).toContainEqual(expect.objectContaining({ name: "web_search", args: expect.objectContaining({ maxUses: 2 }) }));
    expect(await t.query(internal.searches.allowance, { userId: "alice" })).toBe(1);

    await t.mutation(internal.searches.spend, { userId: "alice", count: 1 });
    model = replying(["Without searching."]);
    await alice.mutation(api.chat.send, { nodeId, content: "And another" });
    await runReply();
    expect(toolsOf().map((tool) => tool.name)).not.toContain("web_search");
  });

  test("says what it's searching for until the next step, and stopping clears it", async () => {
    vi.useFakeTimers();
    const { t, alice, nodeId, messages } = await setup({ title: "Job hunt" });
    await alice.mutation(api.chat.send, { nodeId, content: "Find a role" });
    const [, reply] = await messages();

    await t.mutation(internal.messages.startSearching, { messageId: reply._id, content: "Let me look.", query: "frontend roles" });
    expect((await messages())[1]).toMatchObject({ content: "Let me look.", activity: { kind: "search", target: "frontend roles" } });
    await t.mutation(internal.messages.finishSearching, { messageId: reply._id, search: { query: "frontend roles" } });
    // Still said once the search ends: the next step replaces it.
    expect((await messages())[1].activity).toEqual({ kind: "search", target: "frontend roles" });

    await t.mutation(internal.messages.startSearching, { messageId: reply._id, content: "Let me look.", query: "more roles" });
    expect((await messages())[1].activity).toEqual({ kind: "search", target: "more roles" });
    await alice.mutation(api.chat.stop, { nodeId });
    expect((await messages())[1]).toMatchObject({ searches: [{ query: "frontend roles" }], isStreaming: false });
    expect((await messages())[1].activity).toBeUndefined();
  });
});

describe("stop", () => {
  test("closes the reply at once; the job then cancels the model and leaves it", async () => {
    vi.useFakeTimers();
    const { t, alice, nodeId, messages } = await setup({ title: "Pricing" });
    await alice.mutation(api.chat.send, { nodeId, content: "Hi" });
    const [, reply] = await messages();
    await t.mutation(internal.messages.patchStreamingContent, { messageId: reply._id, content: "Start with" });

    await alice.mutation(api.chat.stop, { nodeId });
    expect((await messages())[1]).toMatchObject({ content: "Start with", isStreaming: false, interrupted: "stopped" });

    // The job, still streaming, finds the reply closed on its next save.
    vi.useRealTimers();
    model = replying(["a ", "very ", "long ", "reply ", "indeed"], 60);
    await t.action(internal.chat.respond, { nodeId, messageId: reply._id, userId: "alice" });
    expect((await messages())[1]).toMatchObject({ content: "Start with", interrupted: "stopped" });
    expect(model.doStreamCalls[0].abortSignal?.aborted).toBe(true);
  });

  test("a stopped reply stays in what the AI reads, and the chat takes the next message", async () => {
    vi.useFakeTimers();
    const { t, alice, nodeId, messages, runReply } = await setup({ title: "Pricing" });
    await alice.mutation(api.chat.send, { nodeId, content: "Hi" });
    const [, reply] = await messages();
    await t.mutation(internal.messages.patchStreamingContent, { messageId: reply._id, content: "Hello th" });
    await alice.mutation(api.chat.stop, { nodeId });

    model = replying(["Sure."]);
    await alice.mutation(api.chat.send, { nodeId, content: "Go on" });
    await runReply();
    const prompt = model.doStreamCalls[0].prompt.filter((m) => m.role !== "system");
    expect(prompt.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  });

  test("does nothing when no reply is being written", async () => {
    const { alice, nodeId } = await setup();
    await expect(alice.mutation(api.chat.stop, { nodeId })).resolves.toBeNull();
  });
});

describe("the project's reply count (its tab's spinner)", () => {
  test("goes up while a reply is written and back to 0 however it ends", async () => {
    vi.useFakeTimers();
    const { t, alice, nodeId, messages, runReply } = await setup({ title: "Pricing" });
    const replyingNow = async () => {
      const node = await t.run((ctx) => ctx.db.get(nodeId));
      return (await t.run((ctx) => ctx.db.get(node!.projectId)))?.replying ?? 0;
    };

    // Finished
    model = replying(["Sure."]);
    await alice.mutation(api.chat.send, { nodeId, content: "Hi" });
    expect(await replyingNow()).toBe(1);
    await runReply();
    expect(await replyingNow()).toBe(0);

    // Failed, then retried
    model = failing();
    await alice.mutation(api.chat.send, { nodeId, content: "Again" });
    await runReply();
    expect(await replyingNow()).toBe(0);

    // Stopped: the job finding it closed doesn't count it down twice
    await alice.mutation(api.chat.retry, { nodeId });
    await alice.mutation(api.chat.stop, { nodeId });
    expect(await replyingNow()).toBe(0);
    model = replying(["Late."]);
    await runReply();
    expect(await replyingNow()).toBe(0);

    // Timed out
    await alice.mutation(api.chat.send, { nodeId, content: "Once more" });
    const reply = (await messages()).at(-1)!;
    await t.mutation(internal.messages.expireReply, { messageId: reply._id });
    expect(await replyingNow()).toBe(0);
  });
});

describe("what a reply reads", () => {
  test("a document connected into the chat is in the prompt, before the conversation", async () => {
    vi.useFakeTimers();
    model = replying(["Sure."]);
    const { t, alice, nodeId, runReply } = await setup({ title: "Pricing" });
    const docId = await t.run(async (ctx) => {
      const chat = (await ctx.db.get(nodeId))!;
      const docId = await ctx.db.insert("nodes", {
        userId: "alice",
        projectId: chat.projectId,
        title: "Plans",
        position: { x: -400, y: 0 },
        data: { type: "document" },
      });
      await ctx.db.insert("documents", {
        projectId: chat.projectId,
        userId: "alice",
        nodeId: docId,
        content: "Team is $24 a seat.",
        version: 1,
      });
      await ctx.db.insert("edges", { projectId: chat.projectId, userId: "alice", from: docId, to: nodeId });
      return docId;
    });
    await alice.mutation(api.chat.send, { nodeId, content: "Is Team too expensive?" });
    await runReply();
    const system = model.doStreamCalls[0].prompt.find((m) => m.role === "system");
    expect(system?.content).toContain(
      '<node id="n1" type="document" title="Plans">\n<block n="1">\nTeam is $24 a seat.\n</block>\n</node>',
    );
    expect(docId).toBeDefined();
  });
});
