import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { buildPromptContext, toModelInput } from "./lib/context";
import { KEEP_DELETED_MS } from "./purge";
import { newProject, NOT_FOUND, setup } from "./test.helpers";

/*
 * Images and PDFs: a stored file becomes a node by its type, a chat reads
 * it as the file itself, and purging the node removes the file.
 */

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function canvas() {
  const users = setup();
  const { projectId, chatId } = await newProject(users.alice, "Moodboard");
  const store = (type: string, bytes = 10) =>
    users.t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
  const add = (storageId: Id<"_storage">, title: string) =>
    users.alice.mutation(api.files.addFiles, { projectId, files: [{ storageId, title, position: { x: 0, y: 0 } }] });
  return { ...users, projectId, chatId, store, add };
}

describe("adding files", () => {
  test("an image and a PDF become nodes by their stored type", async () => {
    const { alice, projectId, store } = await canvas();
    const image = await store("image/png", 2048);
    const pdf = await store("application/pdf");
    const ids = await alice.mutation(api.files.addFiles, {
      projectId,
      files: [
        { storageId: image, title: "Mockup", position: { x: 0, y: 0 }, size: { width: 320, height: 240 } },
        { storageId: pdf, title: "Brief", position: { x: 400, y: 0 } },
      ],
    });
    const nodes = await alice.query(api.nodes.list, { projectId });
    const made = ids.map((id) => nodes.find((n) => n._id === id)!);
    expect(made.map((n) => [n.title, n.data])).toEqual([
      ["Mockup", { type: "image", storageId: image, mediaType: "image/png", bytes: 2048 }],
      ["Brief", { type: "pdf", storageId: pdf, bytes: 10 }],
    ]);
    expect(made[0].size).toEqual({ width: 320, height: 240 });
    expect(await alice.query(api.files.url, { nodeId: ids[0] })).toEqual(expect.any(String));
  });

  test("refuses other files, and files that are too big, adding nothing", async () => {
    const { alice, projectId, store, add } = await canvas();
    await expect(add(await store("text/plain"), "Notes")).rejects.toThrow(/Only images/);
    await expect(add(await store("image/png", 5 * 1024 * 1024 + 1), "Huge")).rejects.toThrow(/up to 5MB/);
    const nodes = await alice.query(api.nodes.list, { projectId });
    expect(nodes.map((n) => n.data.type)).toEqual(["chat"]);
  });

  test("not into someone else's project, and not their files", async () => {
    const { bob, projectId, store, add } = await canvas();
    const storageId = await store("image/png");
    await expect(
      bob.mutation(api.files.addFiles, { projectId, files: [{ storageId, title: "x", position: { x: 0, y: 0 } }] }),
    ).rejects.toMatchObject(NOT_FOUND);
    const [nodeId] = await add(storageId, "Mine");
    await expect(bob.query(api.files.url, { nodeId })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("reading files", () => {
  test("a chat reads a connected image and PDF as the files themselves", async () => {
    const { t, alice, chatId, store, add } = await canvas();
    const [image] = await add(await store("image/webp"), "Mockup");
    const [pdf] = await add(await store("application/pdf"), "Brief");
    await alice.mutation(api.edges.connect, { from: image, to: chatId });
    await alice.mutation(api.edges.connect, { from: pdf, to: chatId });
    const context = await t.run((ctx) => buildPromptContext(ctx, chatId));
    const input = toModelInput(context!);
    expect(input.files.map((f) => [f.title, f.type, f.mediaType])).toEqual([
      ["Brief", "pdf", "application/pdf"],
      ["Mockup", "image", "image/webp"],
    ]);
    expect(input.files.every((f) => f.url.length > 0)).toBe(true);
    // Named in <upstream> too, pointing at the attachment.
    expect(input.system).toContain('type="image" title="Mockup"');
    expect(input.system).toContain("attached at the start of the conversation");
  });
});

describe("purging files", () => {
  test("removing an image node for good removes its file", async () => {
    const { t, alice, store, add } = await canvas();
    const storageId = await store("image/png");
    const [nodeId] = await add(storageId, "Mockup");
    await alice.mutation(api.nodes.remove, { nodeIds: [nodeId] });
    // Still there while it can be restored.
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).not.toBeNull();
    vi.advanceTimersByTime(KEEP_DELETED_MS + 1000);
    await t.mutation(internal.purge.deleted, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull();
  });
});
