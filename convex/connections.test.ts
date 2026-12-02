import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { accessTokenFor } from "./connections";
import { buildPromptContext } from "./lib/context";
import { refreshUpstream } from "./linkedDocs";
import { NO_ACCESS, NOT_PUBLIC } from "./lib/integrations/googleDocs";
import { newProject, setup } from "./test.helpers";

/*
 * Connecting Google, and reading private linked docs with it. Google is
 * stubbed: its token, revoke, Docs API and public export endpoints.
 */

const DOC_ID = "1xzMHo32NmQ4-YoBxu5t6QAUJOBPdcaeXDaLBj3-4z1w";
const LINK = `https://docs.google.com/document/d/${DOC_ID}/edit`;
const idToken = (email: string) => `x.${btoa(JSON.stringify({ email })).replace(/=+$/, "")}.y`;

/** What the stub does: whether the doc is public, whether the connected account can open it, how Google answers a refresh. */
let google: { public: boolean; canOpen: boolean; refresh: "ok" | "refused"; issued: number };
const calls: { url: string; body: string; auth: string | null }[] = [];

const fetchStub = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const body = init?.body ? String(init.body) : "";
  const auth = new Headers(init?.headers).get("authorization");
  calls.push({ url, body, auth });
  const json = (value: object, status = 200) => Response.json(value, { status });

  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    const form = new URLSearchParams(body);
    if (form.get("grant_type") === "refresh_token" && google.refresh === "refused") {
      return json({ error: "invalid_grant" }, 400);
    }
    google.issued++;
    return json({
      access_token: `access-${google.issued}`,
      expires_in: 3600,
      scope: "openid email https://www.googleapis.com/auth/documents.readonly",
      ...(form.get("grant_type") === "authorization_code" && {
        refresh_token: "refresh-1",
        id_token: idToken("raji@example.com"),
      }),
    });
  }
  if (url.startsWith("https://oauth2.googleapis.com/revoke")) return new Response("");
  if (url.includes("/export?format=md")) {
    if (!url.includes(DOC_ID)) return new Response("Not found", { status: 404 });
    return google.public
      ? new Response("# Resume\n\nPublic copy.", {
          headers: { "content-type": "text/x-markdown", "content-disposition": 'attachment; filename="Resume.md"' },
        })
      : new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } });
  }
  if (url.startsWith("https://docs.googleapis.com/v1/documents/")) {
    if (!auth?.startsWith("Bearer access-")) return json({}, 401);
    if (!google.canOpen) return json({}, 403);
    return json({
      title: "Resume",
      body: { content: [{ paragraph: { elements: [{ textRun: { content: "Private copy.\n" } }] } }] },
    });
  }
  return new Response("Not found", { status: 404 });
});

beforeEach(() => {
  google = { public: true, canOpen: true, refresh: "ok", issued: 0 };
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

/** Alice starts connecting Google; the state and URL Google would get. */
async function started(user: ReturnType<typeof setup>["alice"], returnTo = "/settings/connections") {
  const { url } = await user.action(api.connections.start, { service: "google", returnTo });
  return { url: new URL(url), state: new URL(url).searchParams.get("state")! };
}

/** Alice, with Google connected. */
async function connected() {
  const users = setup();
  const { state } = await started(users.alice);
  await users.alice.action(api.connections.finish, { service: "google", state, code: "the-code" });
  return users;
}

describe("connecting Google", () => {
  test("starts with Google's sign-in: read-only Docs, offline, PKCE, back to our callback", async () => {
    const { alice } = setup();
    const { url } = await started(alice);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "client-id",
      redirect_uri: "https://mindmap.test/api/connect/google/callback",
      scope: "openid email https://www.googleapis.com/auth/documents.readonly",
      code_challenge_method: "S256",
      access_type: "offline",
    });
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
  });

  test("finishing saves the account; settings see it, never the tokens, which are stored encrypted", async () => {
    const { t, alice } = await connected();
    expect(await alice.query(api.connections.list, {})).toEqual([
      { service: "google", account: "raji@example.com", broken: false },
    ]);
    const row = await t.query(internal.connections.find, { userId: "alice", service: "google" });
    expect(row?.accessToken).toMatch(/^v1\./);
    expect(row?.accessToken).not.toContain("access-1");
    expect(row?.refreshToken).not.toContain("refresh-1");
    // The code was traded with the verifier the start made.
    expect(new URLSearchParams(calls.find((c) => c.url.includes("/token"))!.body).get("code_verifier")).toMatch(/^[\w-]{43}$/);
  });

  test("a sign-in only finishes once, for the user who started it, while it's fresh", async () => {
    const { alice, bob } = setup();
    const refused = { connected: false, returnTo: null };
    const first = await started(alice);
    expect(await bob.action(api.connections.finish, { service: "google", state: first.state, code: "c" })).toEqual(refused);
    // Bob's try used it up.
    expect(await alice.action(api.connections.finish, { service: "google", state: first.state, code: "c" })).toEqual(refused);

    vi.useFakeTimers();
    const second = await started(alice);
    vi.advanceTimersByTime(11 * 60_000);
    expect(await alice.action(api.connections.finish, { service: "google", state: second.state, code: "c" })).toEqual(refused);
    expect(await alice.query(api.connections.list, {})).toEqual([]);
  });

  test("backing out at Google drops the sign-in, saying where it was headed", async () => {
    const { alice } = setup();
    const { state } = await started(alice, "/api/connect/done");
    expect(await alice.action(api.connections.cancel, { service: "google", state })).toEqual({ returnTo: "/api/connect/done" });
    expect(await alice.action(api.connections.cancel, { service: "google", state })).toEqual({ returnTo: null });
  });

  test("only ever goes back to a path on this site", async () => {
    const { alice } = setup();
    const { state } = await started(alice, "https://evil.example/steal");
    expect(await alice.action(api.connections.finish, { service: "google", state, code: "c" })).toEqual({
      connected: true,
      returnTo: "/settings/connections",
    });
  });

  test("an expired access token is refreshed; a refused refresh marks it broken", async () => {
    vi.useFakeTimers();
    const { t, alice } = await connected();
    const token = () => t.action(async (ctx) => await accessTokenFor(ctx, "alice", "google"));
    expect(await token()).toBe("access-1");
    vi.advanceTimersByTime(3600_000);
    expect(await token()).toBe("access-2");

    vi.advanceTimersByTime(3600_000);
    google.refresh = "refused";
    expect(await token()).toBeNull();
    expect(await alice.query(api.connections.list, {})).toMatchObject([{ broken: true }]);
    expect(await t.action(async (ctx) => await accessTokenFor(ctx, "bob", "google"))).toBeNull();
  });

  test("disconnecting revokes the token with Google and forgets it", async () => {
    const { alice } = await connected();
    await alice.action(api.connections.disconnect, { service: "google" });
    expect(new URLSearchParams(calls.find((c) => c.url.includes("/revoke"))!.body).get("token")).toBe("refresh-1");
    expect(await alice.query(api.connections.list, {})).toEqual([]);
  });
});

describe("private linked docs", () => {
  test("a public doc is read without anyone's token, even when connected", async () => {
    const { alice } = await connected();
    const { projectId } = await newProject(alice);
    calls.length = 0;
    const { nodeId } = await alice.action(api.linkedDocs.add, { projectId, url: LINK, position: { x: 0, y: 0 } });
    expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject({ content: "# Resume\n\nPublic copy." });
    expect(calls.some((c) => c.url.includes("docs.googleapis.com") || c.url.includes("/token"))).toBe(false);
  });

  test("a private doc is read with its owner's connection", async () => {
    google.public = false;
    const { alice } = await connected();
    const { projectId } = await newProject(alice);
    const { nodeId } = await alice.action(api.linkedDocs.add, { projectId, url: LINK, position: { x: 0, y: 0 } });
    expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject({ content: "Private copy.", problem: null });
    expect(calls.find((c) => c.url.includes("docs.googleapis.com"))?.auth).toBe("Bearer access-1");
  });

  test("without a connection a private doc is added waiting, and read with its real title once its owner connects", async () => {
    vi.useFakeTimers();
    google.public = false;
    const { t, alice, bob } = setup();
    const { projectId, chatId } = await newProject(alice);
    const { nodeId, title } = await alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: chatId });
    expect(title).toBe("Google Doc");
    const waiting = { needs: { service: "google", reason: "connect" }, problem: NOT_PUBLIC, content: "" };
    expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject(waiting);
    expect(await alice.query(api.linkedDocs.waiting, { nodeIds: [nodeId] })).toMatchObject([{ nodeId, title: "Google Doc" }]);
    // Only its owner is asked to act.
    expect(await bob.query(api.linkedDocs.waiting, { nodeIds: [nodeId] })).toEqual([]);

    const { state } = await started(alice);
    await alice.action(api.connections.finish, { service: "google", state, code: "the-code" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject({ content: "Private copy.", problem: null, needs: null });
    expect((await alice.query(api.nodes.list, { projectId })).find((n) => n._id === nodeId)?.title).toBe("Resume");
    expect(await alice.query(api.linkedDocs.waiting, { nodeIds: [nodeId] })).toEqual([]);
  });

  test("connected as an account that can't open the doc: it waits on another account", async () => {
    google.public = false;
    google.canOpen = false;
    const { alice } = await connected();
    const { projectId } = await newProject(alice);
    const { nodeId } = await alice.action(api.linkedDocs.add, { projectId, url: LINK, position: { x: 0, y: 0 } });
    expect(await alice.query(api.linkedDocs.get, { nodeId })).toMatchObject({
      needs: { service: "google", reason: "noAccess" },
      problem: NO_ACCESS,
    });
  });

  test("the AI is told when a linked doc can't be read, or its copy may be old", async () => {
    google.public = false;
    const { t, alice } = setup();
    const { projectId, chatId } = await newProject(alice);
    await alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: chatId });
    const context = await t.run(async (ctx) => await buildPromptContext(ctx, chatId));
    expect(context?.upstream.find((n) => n.title === "Google Doc")?.body).toBe(`(Can't be read yet: ${NOT_PUBLIC})`);
  });

  test("a doc that can't be read isn't tried again before every reply, only once it's been a while", async () => {
    vi.useFakeTimers();
    google.public = false;
    const { t, alice } = setup();
    const { projectId, chatId } = await newProject(alice);
    await alice.action(api.linkedDocs.add, { projectId, url: LINK, connectTo: chatId });
    const exports = () => calls.filter((c) => c.url.includes("/export?format=md")).length;
    const before = exports();
    await t.action(async (ctx) => await refreshUpstream(ctx, chatId));
    expect(exports()).toBe(before);
    vi.advanceTimersByTime(61_000);
    await t.action(async (ctx) => await refreshUpstream(ctx, chatId));
    expect(exports()).toBe(before + 1);
  });

  test("a gone or unreachable doc still can't be added", async () => {
    const { alice } = setup();
    const { projectId } = await newProject(alice);
    await expect(
      alice.action(api.linkedDocs.add, { projectId, url: LINK.replace(DOC_ID, "x".repeat(30)), position: { x: 0, y: 0 } }),
    ).rejects.toThrow(/Couldn't find/);
  });
});
