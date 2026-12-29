import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { buildPromptContext, toModelInput } from "./lib/context";
import type { UnplacedOp } from "./lib/canvasOps";
import { CHANGED } from "./lib/integrations/googleDocs";
import { editAccessNeeded, readSuggestion } from "./lib/suggestions";
import { PROPOSE_TOOL, REQUEST_EDIT_ACCESS_TOOL } from "./lib/tools";
import { newProject, setup } from "./test.helpers";

/*
 * Editing a Google Doc. A public doc is read without anyone's token, even
 * when its owner is connected, until they ask to edit it; from then on
 * it's read as them, shown to the AI as numbered paragraphs, and accepted
 * edits are written to Google at the version the AI read, then read
 * again. Google is stubbed: its token, export, documents.get and
 * batchUpdate endpoints.
 */

const DOC_ID = "1xzMHo32NmQ4-YoBxu5t6QAUJOBPdcaeXDaLBj3-4z1w";
const LINK = `https://docs.google.com/document/d/${DOC_ID}/edit`;
const DOCS = "https://www.googleapis.com/auth/documents";

/** The stub's doc (paragraphs at their positions) and how Google answers. */
let google: { revision: string; paragraphs: string[]; refuseWrite: boolean; apiStatus: number };
const calls: { url: string; body: string }[] = [];

function docJson() {
  let index = 1;
  const content = google.paragraphs.map((text) => {
    const start = index;
    index += text.length + 1;
    return {
      startIndex: start,
      endIndex: index,
      paragraph: { elements: [{ textRun: { content: `${text}\n` } }], paragraphStyle: { namedStyleType: "NORMAL_TEXT" } },
    };
  });
  return { title: "Resume", revisionId: google.revision, body: { content: [{ startIndex: 0, endIndex: 1 }, ...content] } };
}

const fetchStub = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const body = init?.body ? String(init.body) : "";
  calls.push({ url, body });
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    // The code "unticked" is a sign-in where the Docs box was left unticked.
    const unticked = new URLSearchParams(body).get("code") === "unticked";
    return Response.json({
      access_token: "access",
      refresh_token: "refresh",
      expires_in: 3600,
      scope: unticked ? "openid email" : `openid email ${DOCS}`,
    });
  }
  if (url.includes("/export?format=md")) {
    return new Response("Public copy.", {
      headers: { "content-type": "text/x-markdown", "content-disposition": 'attachment; filename="Resume.md"' },
    });
  }
  if (url.endsWith(":batchUpdate")) {
    // As Google answers: a request it won't apply, or one made against an older revision.
    if (google.refuseWrite) return new Response('{"error":{"message":"Invalid requests[0].deleteContentRange"}}', { status: 400 });
    const { writeControl } = JSON.parse(body) as { writeControl: { requiredRevisionId: string } };
    if (writeControl.requiredRevisionId !== google.revision) {
      return new Response('{"error":{"message":"The required revision ID does not match the latest revision."}}', { status: 400 });
    }
    google.paragraphs = ["Raji", "Senior designer"];
    google.revision = "r2";
    return Response.json({});
  }
  if (url.startsWith("https://docs.googleapis.com/v1/documents/")) {
    return google.apiStatus === 200 ? Response.json(docJson()) : new Response("{}", { status: google.apiStatus });
  }
  return new Response("Not found", { status: 404 });
});

beforeEach(() => {
  google = { revision: "r1", paragraphs: ["Raji", "Designer"], refuseWrite: false, apiStatus: 200 };
  calls.length = 0;
  vi.stubGlobal("fetch", fetchStub);
  vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
  vi.stubEnv("GOOGLE_DOCS_CLIENT_ID", "client-id");
  vi.stubEnv("GOOGLE_DOCS_CLIENT_SECRET", "client-secret");
  vi.stubEnv("SITE_URL", "https://mindmap.test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

type Users = ReturnType<typeof setup>;

/** Signs Alice in to Google, as the callback would. */
async function connect({ alice, t }: Users, code = "the-code") {
  const { url } = await alice.action(api.connections.start, { service: "google", returnTo: "/" });
  const state = new URL(url).searchParams.get("state")!;
  const finished = await alice.action(api.connections.finish, { service: "google", state, code });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return finished;
}

/** Alice, connected to Google or not, with a chat reading her public resume. */
async function linked({ connected = true } = {}) {
  vi.useFakeTimers();
  const users = setup();
  if (connected) await connect(users);
  const { projectId, chatId } = await newProject(users.alice);
  const { nodeId } = await users.alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: chatId });
  return { ...users, projectId, chatId, docId: nodeId };
}

/** A reply in the chat, as the reply job would close it: suggesting `ops`, or needing edit access to docs. */
async function reply(
  { t, alice }: Users,
  chatId: Id<"nodes">,
  { ops, needsEditAccess }: { ops?: UnplacedOp[]; needsEditAccess?: Id<"nodes">[] },
) {
  const messageId = await t.run(async (ctx) => {
    const chat = (await ctx.db.query("chats").withIndex("by_nodeId", (q) => q.eq("nodeId", chatId)).unique())!;
    return await ctx.db.insert("messages", { projectId: chat.projectId, chatId: chat._id, role: "assistant", content: "", index: 0, isStreaming: true });
  });
  await t.mutation(internal.messages.finishStreamingMessage, {
    messageId,
    content: "Here.",
    ...(ops && { suggestion: { reason: "Updates the title", ops } }),
    ...(needsEditAccess && {
      needsEditAccess: needsEditAccess.map((nodeId) => ({
        nodeId,
        title: "Resume",
        provider: "googleDocs" as const,
        service: "google" as const,
        attempted: false,
      })),
    }),
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return (await alice.query(api.suggestions.listByNode, { nodeId: chatId })).at(-1);
}

const shown = async ({ t }: Users, chatId: Id<"nodes">) =>
  toModelInput((await t.run(async (ctx) => await buildPromptContext(ctx, chatId)))!).system;

const titleEdit = (docId: Id<"nodes">, revision = "r1"): UnplacedOp => ({
  op: "editLinkedDoc",
  nodeId: docId,
  revision,
  edits: [{ type: "replace", block: 2, markdown: "Senior designer" }],
});

/** Alice's resume, asked to edit, so it's read as her and editable. */
async function editing() {
  const users = await linked();
  await reply(users, users.chatId, { needsEditAccess: [users.docId] });
  return users;
}

describe("connecting", () => {
  test("a sign-in that leaves the Docs box unticked isn't saved, and says why", async () => {
    vi.useFakeTimers();
    const users = setup();
    expect(await connect(users, "unticked")).toEqual({ connected: false, returnTo: "/", missingAccess: true });
    expect(await users.alice.query(api.connections.list, {})).toEqual([]);
  });
});

describe("reading", () => {
  test("not connected, a public doc reads fine, without a token, read-only", async () => {
    const users = await linked({ connected: false });
    expect(await shown(users, users.chatId)).toContain(`type="linkedDoc" title="Resume" url="${LINK}" editable="false">\nPublic copy.`);
  });

  test("connected, a public doc is read as its owner, editable from the start: nothing to ask for", async () => {
    const users = await linked();
    expect(calls.some((c) => c.url.includes("/export?format=md"))).toBe(false);
    expect(await shown(users, users.chatId)).toContain(`title="Resume" url="${LINK}" editable="true">`);
  });

  test("asked to edit, it's read as its owner from then on, numbered for the AI, and ready to ask again", async () => {
    const users = await editing();
    expect(await shown(users, users.chatId)).toContain(
      `type="linkedDoc" title="Resume" url="${LINK}" editable="true">\n<block n="1">\nRaji\n</block>\n<block n="2">\nDesigner\n</block>`,
    );
    expect(await users.alice.query(api.linkedDocs.editStateOf, { nodeIds: [users.docId] })).toEqual([{ nodeId: users.docId, state: "ready" }]);
  });

  test("asked to edit without a connection, it stays readable and read-only until they connect", async () => {
    const users = await linked({ connected: false });
    await reply(users, users.chatId, { needsEditAccess: [users.docId] });
    expect(await users.alice.query(api.linkedDocs.editStateOf, { nodeIds: [users.docId] })).toEqual([{ nodeId: users.docId, state: "pending" }]);
    expect(await shown(users, users.chatId)).toContain('editable="false">\nPublic copy.');
    await connect(users);
    expect(await users.alice.query(api.linkedDocs.editStateOf, { nodeIds: [users.docId] })).toEqual([{ nodeId: users.docId, state: "ready" }]);
  });

  test("the AI asking for edit access, or suggesting edits to a read-only doc anyway, needs edit access; the edits are dropped", async () => {
    // Not connected, so the public doc is read-only.
    const users = await linked({ connected: false });
    const context = (await users.t.run(async (ctx) => await buildPromptContext(ctx, users.chatId)))!;
    const need = { nodeId: users.docId, title: "Resume", provider: "googleDocs", service: "google" };
    const tried = [
      { toolName: PROPOSE_TOOL, input: { reason: "Renames", edits: [{ document: "n1", changes: [{ type: "replace", block: 1, markdown: "Ada" }] }] } },
    ] as unknown as Parameters<typeof editAccessNeeded>[0];
    expect(readSuggestion(tried, context)).toBeUndefined();
    expect(editAccessNeeded(tried, context)).toEqual([{ ...need, attempted: true }]);
    const asked = [{ toolName: REQUEST_EDIT_ACCESS_TOOL, input: { documents: ["n1"] } }] as unknown as Parameters<typeof editAccessNeeded>[0];
    expect(editAccessNeeded(asked, context)).toEqual([{ ...need, attempted: false }]);
  });
});

describe("editing, when things don't fit", () => {
  test("asked to edit but its owner can't open it as themselves, a public doc still reads, read-only, saying why", async () => {
    google.apiStatus = 403;
    const users = await editing();
    expect(await shown(users, users.chatId)).toContain('editable="false">\nPublic copy.');
    expect(await users.alice.query(api.linkedDocs.editStateOf, { nodeIds: [users.docId] })).toMatchObject([
      { nodeId: users.docId, state: "failed", problem: expect.stringMatching(/can't open/) },
    ]);
  });

  test("only the chat owner's own docs switch to being edited", async () => {
    const users = await linked();
    await users.t.run(async (ctx) => {
      const copy = (await ctx.db.query("linkedDocs").withIndex("by_nodeId", (q) => q.eq("nodeId", users.docId)).unique())!;
      await ctx.db.patch(copy._id, { userId: "bob" });
      await ctx.db.patch(users.docId, { userId: "bob" });
    });
    await reply(users, users.chatId, { needsEditAccess: [users.docId] });
    const copy = await users.t.run(
      async (ctx) => await ctx.db.query("linkedDocs").withIndex("by_nodeId", (q) => q.eq("nodeId", users.docId)).unique(),
    );
    expect(copy?.editing).toBeUndefined();
    expect(await users.alice.query(api.linkedDocs.editStateOf, { nodeIds: [users.docId] })).toEqual([{ nodeId: users.docId, state: "notYours" }]);
  });

  test("a doc with too many paragraphs to edit stays read-only, saying why", async () => {
    google.paragraphs = Array.from({ length: 3001 }, (_, i) => `Line ${i}`);
    const users = await editing();
    expect(await users.alice.query(api.linkedDocs.editStateOf, { nodeIds: [users.docId] })).toMatchObject([
      { state: "failed", problem: expect.stringMatching(/too long/) },
    ]);
  });

  test("an editable doc too big for the AI's share of the context is shown read-only", async () => {
    google.paragraphs = Array.from({ length: 1200 }, (_, i) => `Paragraph ${i} `.repeat(10));
    const users = await editing();
    expect(await shown(users, users.chatId)).toContain(`title="Resume" url="${LINK}" editable="false">`);
  });

  test("an edit Google won't apply says so, rather than that the doc changed", async () => {
    const users = await editing();
    const suggestion = (await reply(users, users.chatId, { ops: [titleEdit(users.docId)] }))!;
    google.refuseWrite = true;
    await users.alice.mutation(api.suggestions.accept, { suggestionId: suggestion._id });
    await users.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await users.alice.query(api.suggestions.listByNode, { nodeId: users.chatId })).at(-1)?.applied).toMatchObject({
      state: "failed",
      problem: expect.stringMatching(/couldn't make these edits/),
    });
  });
});

describe("applying edits", () => {
  test("accepting writes the edits at the version the AI read, then reads the doc again", async () => {
    const users = await editing();
    const suggestion = (await reply(users, users.chatId, { ops: [titleEdit(users.docId)] }))!;
    expect(suggestion.changes).toMatchObject([
      { kind: "edit", title: "Resume", service: "google", changes: [{ type: "replace", before: "Designer", after: "Senior designer" }] },
    ]);

    await users.alice.mutation(api.suggestions.accept, { suggestionId: suggestion._id });
    await users.t.finishAllScheduledFunctions(vi.runAllTimers);

    const write = JSON.parse(calls.find((c) => c.url.endsWith(":batchUpdate"))!.body) as { writeControl: object; requests: object[] };
    expect(write.writeControl).toEqual({ requiredRevisionId: "r1" });
    expect(write.requests[0]).toEqual({ deleteContentRange: { range: { startIndex: 6, endIndex: 14 } } });
    expect((await users.alice.query(api.suggestions.listByNode, { nodeId: users.chatId })).at(-1)?.applied).toEqual({ state: "done" });
    expect(await shown(users, users.chatId)).toContain("Senior designer");
  });

  test("if the doc changed in Google since, nothing is written and it says why", async () => {
    const users = await editing();
    const suggestion = (await reply(users, users.chatId, { ops: [titleEdit(users.docId)] }))!;
    google.revision = "r9";
    await users.alice.mutation(api.suggestions.accept, { suggestionId: suggestion._id });
    await users.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await users.alice.query(api.suggestions.listByNode, { nodeId: users.chatId })).at(-1)?.applied).toEqual({
      state: "failed",
      problem: CHANGED,
    });
  });

  test("edits made against an older version than the copy are out of date", async () => {
    const users = await editing();
    expect((await reply(users, users.chatId, { ops: [titleEdit(users.docId, "r0")] }))?.state).toBe("out_of_date");
  });

  test("only the doc's owner can apply edits to it", async () => {
    const users = await editing();
    const suggestion = (await reply(users, users.chatId, { ops: [titleEdit(users.docId)] }))!;
    // The project handed to Bob, as a teammate would see Alice's suggestion.
    await users.t.run(async (ctx) => await ctx.db.patch(users.projectId, { userId: "bob" }));
    await expect(users.bob.mutation(api.suggestions.accept, { suggestionId: suggestion._id })).rejects.toThrow(/owner/);
  });
});
