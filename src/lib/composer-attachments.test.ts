import { afterEach, describe, expect, test, vi } from "vitest";
import type { Id } from "@convex/dataModel";
import { MAX_DROPPED } from "./dropped-files";
import {
  createComposerAttachments,
  LINK_PAUSE_MS,
  LINK_PROBLEM,
  reduce,
  EMPTY,
  type Prepared,
  type Target,
  type Tile,
} from "./composer-attachments";

/*
 * A composer's attachments, with Convex faked: each node is made when the
 * test says so, so the in-between moments (still making, removed meanwhile,
 * sent meanwhile) can be checked.
 */

const CHAT: Target = { projectId: "p1" as Id<"projects">, chatId: "c1" as Id<"nodes"> };
const DOC_A = "https://docs.google.com/document/d/aaaaaaaaaaaaaaaaaaaaaaaa/edit";
const DOC_B = "https://docs.google.com/document/d/bbbbbbbbbbbbbbbbbbbbbbbb/edit";

type Making = { prepared: Prepared; resolve: (title?: string) => Id<"nodes">; reject: (err: Error) => void };

function setup() {
  const makings: Making[] = [];
  let made = 0;
  const deps = {
    // Every file is a markdown document.
    screen: vi.fn(async (files: File[]) => ({
      accepted: files.map((file) => ({ file, kind: "document" as const, title: file.name })),
      refused: [],
      overflow: false,
    })),
    mediaExtras: vi.fn(async () => ({})),
    makeNode: vi.fn(
      (prepared: Prepared) =>
        new Promise<{ nodeId: Id<"nodes">; title?: string }>((resolve, reject) => {
          makings.push({
            prepared,
            resolve: (title) => {
              const nodeId = `n${++made}` as Id<"nodes">;
              resolve({ nodeId, title });
              return nodeId;
            },
            reject,
          });
        }),
    ),
    removeNodes: vi.fn(async () => null),
    objectUrl: vi.fn(() => "blob:x"),
    revokeUrl: vi.fn(),
    showError: vi.fn(),
  };
  const store = createComposerAttachments(deps);
  return { store, deps, makings, tiles: () => store.getSnapshot().tiles };
}

const file = (name: string) => new File([`# ${name}`], name, { type: "text/markdown" });
/** Lets pending promises run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => vi.useRealTimers());

describe("files", () => {
  test("with a chat, a file becomes a node at once, its tile busy until then", async () => {
    const { store, makings, tiles } = setup();
    await store.attach([file("a.md")], CHAT);
    expect(tiles()).toMatchObject([{ kind: "document", title: "a.md", busy: true }]);
    await settle();
    expect(tiles()[0].excerpt).toBe("# a.md");
    makings[0].resolve();
    await settle();
    expect(tiles()[0].busy).toBe(false);
    expect(store.getSnapshot().nodeIds).toEqual(["n1"]);
  });

  test("without a chat, files wait, ready; sending makes their nodes, in order", async () => {
    const { store, deps, makings, tiles } = setup();
    await store.attach([file("a.md"), file("b.md")], null);
    await settle();
    expect(tiles().map((t) => t.busy)).toEqual([false, false]);
    expect(deps.makeNode).not.toHaveBeenCalled();
    const sent = store.commit(CHAT);
    await settle();
    makings[1].resolve();
    makings[0].resolve();
    expect(await sent).toEqual(["n2", "n1"]);
  });

  test("a message holds up to the limit, links and files counted together", async () => {
    const { store, deps, tiles } = setup();
    store.draftChanged(DOC_A, true, null);
    await store.attach(
      Array.from({ length: MAX_DROPPED }, (_, i) => file(`${i}.md`)),
      null,
    );
    expect(tiles()).toHaveLength(MAX_DROPPED);
    expect(deps.showError).toHaveBeenCalledWith(`A message can have up to ${MAX_DROPPED} files.`);
    // Past the limit, a link stays text.
    store.draftChanged(`${DOC_A} ${DOC_B}`, true, null);
    expect(tiles().filter((t) => t.kind === "linkedDoc")).toHaveLength(1);
  });

  test("a file that fails to attach goes, saying why", async () => {
    const { store, deps, makings, tiles } = setup();
    await store.attach([file("a.md")], CHAT);
    await settle();
    makings[0].reject(new Error("Too big"));
    await settle();
    expect(tiles()).toEqual([]);
    expect(deps.showError).toHaveBeenCalledWith(new Error("Too big"), "Couldn't attach a.md");
  });

  test("a file that fails while sending stops the send and stays, to try again", async () => {
    const { store, makings, tiles } = setup();
    await store.attach([file("a.md")], null);
    await settle();
    const sent = store.commit(CHAT);
    await settle();
    makings[0].reject(new Error("Offline"));
    await expect(sent).rejects.toThrow("Offline");
    expect(tiles()).toMatchObject([{ title: "a.md", busy: false }]);
  });
});

describe("doc links in the message", () => {
  test("a pasted link gets a tile at once, named for its provider until it's read", async () => {
    const { store, makings, tiles } = setup();
    store.draftChanged(`see ${DOC_A}`, true, CHAT);
    expect(tiles()).toMatchObject([{ kind: "linkedDoc", provider: "googleDocs", title: "Google Doc", busy: true }]);
    await settle();
    makings[0].resolve("Resume");
    await settle();
    expect(tiles()).toMatchObject([{ title: "Resume", busy: false }]);
  });

  test("a typed link waits for typing to pause", () => {
    vi.useFakeTimers();
    const { store, tiles } = setup();
    store.draftChanged(DOC_A, false, CHAT);
    expect(tiles()).toEqual([]);
    vi.advanceTimersByTime(LINK_PAUSE_MS);
    expect(tiles()).toHaveLength(1);
  });

  test("editing a link swaps its tile in place, deleting the old node", async () => {
    const { store, deps, makings, tiles } = setup();
    store.draftChanged(DOC_A, true, CHAT);
    await settle();
    makings[0].resolve();
    await settle();
    const first = tiles()[0].key;
    store.draftChanged(DOC_B, true, CHAT);
    expect(tiles()).toHaveLength(1);
    expect(tiles()[0].slot).toBe(first);
    expect(deps.removeNodes).toHaveBeenCalledWith(["n1"]);
  });

  test("a tile removed while its node is made has the node deleted once it is", async () => {
    const { store, deps, makings, tiles } = setup();
    store.draftChanged(DOC_A, true, CHAT);
    store.remove(tiles()[0].key);
    expect(tiles()).toEqual([]);
    await settle();
    makings[0].resolve();
    await settle();
    expect(deps.removeNodes).toHaveBeenCalledWith(["n1"]);
    expect(store.getSnapshot().nodeIds).toEqual([]);
  });

  test("its ✕ leaves the link as text: it isn't attached again until it leaves the message", () => {
    const { store, tiles } = setup();
    store.draftChanged(DOC_A, true, null);
    store.remove(tiles()[0].key);
    store.draftChanged(`${DOC_A} more`, true, null);
    expect(tiles()).toEqual([]);
    store.draftChanged("gone", true, null);
    store.draftChanged(DOC_A, true, null);
    expect(tiles()).toHaveLength(1);
  });

  test("sending right after typing a link waits for its node", async () => {
    vi.useFakeTimers();
    const { store, makings } = setup();
    store.draftChanged(DOC_A, false, CHAT);
    const sent = store.commit(CHAT);
    await vi.advanceTimersByTimeAsync(0);
    expect(makings).toHaveLength(1);
    makings[0].resolve();
    expect(await sent).toEqual(["n1"]);
  });

  test("a link that won't load says so, and is sent as text", async () => {
    const { store, makings, tiles } = setup();
    store.draftChanged(DOC_A, true, CHAT);
    await settle();
    makings[0].reject(new Error("Not found"));
    await settle();
    expect(tiles()).toMatchObject([{ busy: false, problem: LINK_PROBLEM }]);
    expect(await store.commit(CHAT)).toEqual([]);
    // Deleting it takes the tile off.
    store.draftChanged("", true, CHAT);
    expect(tiles()).toEqual([]);
  });
});

test("after sending, the tiles go and their nodes stay", async () => {
  const { store, deps, makings, tiles } = setup();
  store.draftChanged(DOC_A, true, CHAT);
  await settle();
  makings[0].resolve();
  expect(await store.commit(CHAT)).toEqual(["n1"]);
  store.clear();
  expect(tiles()).toEqual([]);
  expect(deps.removeNodes).not.toHaveBeenCalled();
});

describe("reduce", () => {
  const tile = (key: string, extra: Partial<Tile> = {}): Tile => ({
    key,
    kind: "document",
    title: key,
    status: "ready",
    prepared: Promise.resolve({ kind: "link", url: "" }),
    objectUrls: [],
    ...extra,
  });

  test("an update adds local previews to the ones it has", () => {
    const state = reduce(EMPTY, { type: "add", tile: tile("a", { objectUrls: ["blob:1"] }) });
    const next = reduce(state, { type: "update", key: "a", patch: { objectUrls: ["blob:2"] } });
    expect(next.tiles[0].objectUrls).toEqual(["blob:1", "blob:2"]);
  });

  test("an update to a tile that's gone changes nothing", () => {
    expect(reduce(EMPTY, { type: "update", key: "a", patch: { title: "x" } })).toBe(EMPTY);
  });
});
