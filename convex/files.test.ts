import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { buildPromptContext, toModelInput } from "./lib/context";
import { KEEP_DELETED_MS, KEEP_UNUSED_FILE_MS } from "./purge";
import { newProject, NOT_FOUND, setup } from "./test.helpers";

/*
 * Images and PDFs: a stored file becomes a node by its type, a chat reads
 * it as the file itself, a refused batch leaves no files behind, and
 * files no node uses are swept.
 */

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function canvas() {
  const users = setup();
  const { projectId, chatId } = await newProject(users.alice, "Moodboard");
  const store = (type: string, bytes = 10) =>
    users.t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
  const exists = (storageId: Id<"_storage">) => users.t.run(async (ctx) => (await ctx.db.system.get("_storage", storageId)) !== null);
  const add = async (storageId: Id<"_storage">, title: string) => {
    const result = await users.alice.mutation(api.files.addFiles, {
      projectId,
      files: [{ storageId, title, position: { x: 0, y: 0 } }],
    });
    if ("error" in result) throw new Error(result.error);
    return result.nodeIds;
  };
  return { ...users, projectId, chatId, store, exists, add };
}

describe("adding files", () => {
  test("an image and a PDF become nodes by their stored type, a PDF with its preview and page count", async () => {
    const { alice, projectId, store } = await canvas();
    const image = await store("image/png", 2048);
    const pdf = await store("application/pdf");
    const preview = await store("image/webp");
    const result = await alice.mutation(api.files.addFiles, {
      projectId,
      files: [
        { storageId: image, title: "Mockup", position: { x: 0, y: 0 }, size: { width: 320, height: 240 } },
        { storageId: pdf, title: "Brief", position: { x: 400, y: 0 }, previewStorageId: preview, pageCount: 12 },
      ],
    });
    if ("error" in result) throw new Error(result.error);
    const nodes = await alice.query(api.nodes.list, { projectId });
    const made = result.nodeIds.map((id) => nodes.find((n) => n._id === id)!);
    expect(made.map((n) => [n.title, n.data])).toEqual([
      ["Mockup", { type: "image", storageId: image, mediaType: "image/png", bytes: 2048 }],
      ["Brief", { type: "pdf", storageId: pdf, bytes: 10, previewStorageId: preview, pageCount: 12 }],
    ]);
    expect(made[0].size).toEqual({ width: 320, height: 240 });
    expect(await alice.query(api.files.url, { nodeId: result.nodeIds[0] })).toEqual(expect.any(String));
    expect(await alice.query(api.files.previewUrl, { nodeId: result.nodeIds[1] })).toEqual(expect.any(String));
  });

  test("a refused file adds nothing and deletes the whole batch", async () => {
    const { alice, projectId, store, exists } = await canvas();
    const fine = await store("image/png");
    const notes = await store("text/plain");
    const result = await alice.mutation(api.files.addFiles, {
      projectId,
      files: [
        { storageId: fine, title: "Fine", position: { x: 0, y: 0 } },
        { storageId: notes, title: "Notes", position: { x: 400, y: 0 } },
      ],
    });
    expect(result).toEqual({ error: "Notes: Only images (PNG, JPEG, GIF, WebP) and PDFs can be added" });
    expect(await alice.query(api.nodes.list, { projectId })).toHaveLength(1);
    expect([await exists(fine), await exists(notes)]).toEqual([false, false]);
  });

  test("refuses files that are too big, and bad previews", async () => {
    const { alice, projectId, store, exists } = await canvas();
    const huge = await alice.mutation(api.files.addFiles, {
      projectId,
      files: [{ storageId: await store("image/png", 5 * 1024 * 1024 + 1), title: "Huge", position: { x: 0, y: 0 } }],
    });
    expect(huge).toEqual({ error: "Huge: Images can be up to 5MB" });

    const pdf = await store("application/pdf");
    const notImage = await store("application/pdf");
    const badPreview = await alice.mutation(api.files.addFiles, {
      projectId,
      files: [{ storageId: pdf, title: "Brief", position: { x: 0, y: 0 }, previewStorageId: notImage }],
    });
    expect(badPreview).toEqual({ error: "Brief: its preview isn't an image" });
    expect([await exists(pdf), await exists(notImage)]).toEqual([false, false]);
  });

  test("not into someone else's project, and not their files", async () => {
    const { bob, projectId, store, add } = await canvas();
    const storageId = await store("image/png");
    await expect(
      bob.mutation(api.files.addFiles, { projectId, files: [{ storageId, title: "x", position: { x: 0, y: 0 } }] }),
    ).rejects.toMatchObject(NOT_FOUND);
    const [nodeId] = await add(storageId, "Mine");
    await expect(bob.query(api.files.url, { nodeId })).rejects.toMatchObject(NOT_FOUND);
    await expect(bob.query(api.files.previewUrl, { nodeId })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("attaching files in a chat's composer", () => {
  test("files and markdown become nodes left of the chat, connected into it", async () => {
    const { alice, projectId, chatId, store } = await canvas();
    const result = await alice.mutation(api.files.addFiles, {
      projectId,
      connectTo: chatId,
      files: [
        { storageId: await store("application/pdf"), title: "Resume" },
        { storageId: await store("image/png"), title: "Screenshot" },
      ],
    });
    if ("error" in result) throw new Error(result.error);
    const [doc] = await alice.mutation(api.nodes.importDocuments, {
      projectId,
      connectTo: chatId,
      documents: [{ title: "Job post", content: "We need a designer." }],
    });
    const nodes = await alice.query(api.nodes.list, { projectId });
    const chat = nodes.find((n) => n._id === chatId)!;
    const attached = [...result.nodeIds, doc].map((id) => nodes.find((n) => n._id === id)!);
    // A column to the chat's left, each below the last.
    for (const node of attached) expect(node.position.x + (node.size?.width ?? 280)).toBeLessThan(chat.position.x);
    const ys = attached.map((n) => n.position.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    const edges = await alice.query(api.edges.list, { projectId });
    expect(edges.filter((e) => e.to === chatId).map((e) => e.from).sort()).toEqual([...result.nodeIds, doc].sort());
  });

  test("a message keeps what was attached, and the chat is told", async () => {
    const { t, alice, projectId, chatId, store } = await canvas();
    const result = await alice.mutation(api.files.addFiles, {
      projectId,
      connectTo: chatId,
      files: [{ storageId: await store("application/pdf"), title: "Resume" }],
    });
    if ("error" in result) throw new Error(result.error);
    await alice.mutation(api.chat.send, { nodeId: chatId, content: "Tailor this", attachments: result.nodeIds });
    const messages = await alice.query(api.messages.listByNode, { nodeId: chatId });
    expect(messages[0]).toMatchObject({ content: "Tailor this", attachments: result.nodeIds });
    const input = toModelInput((await t.run((ctx) => buildPromptContext(ctx, chatId)))!);
    expect(input.messages[0].content).toBe('Tailor this\n\n<attached>n1 "Resume"</attached>');
  });

  test("not into someone else's chat, and not their nodes as attachments", async () => {
    const { bob, alice, projectId, chatId, store } = await canvas();
    const theirs = await newProject(bob, "Bob's");
    await expect(
      alice.mutation(api.files.addFiles, {
        projectId,
        connectTo: theirs.chatId,
        files: [{ storageId: await store("image/png"), title: "x" }],
      }),
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      alice.mutation(api.chat.send, { nodeId: chatId, content: "Hi", attachments: [theirs.chatId] }),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  test("a file needs a position or a chat to go beside", async () => {
    const { alice, projectId, store } = await canvas();
    await expect(
      alice.mutation(api.files.addFiles, { projectId, files: [{ storageId: await store("image/png"), title: "x" }] }),
    ).rejects.toThrow(/position, or a chat/);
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

describe("removing files", () => {
  test("purging a PDF node removes its file and its preview", async () => {
    const { t, alice, projectId, store, exists } = await canvas();
    const pdf = await store("application/pdf");
    const preview = await store("image/png");
    const result = await alice.mutation(api.files.addFiles, {
      projectId,
      files: [{ storageId: pdf, title: "Brief", position: { x: 0, y: 0 }, previewStorageId: preview }],
    });
    if ("error" in result) throw new Error(result.error);
    await alice.mutation(api.nodes.remove, { nodeIds: result.nodeIds });
    // Still there while it can be restored.
    expect(await exists(pdf)).toBe(true);
    vi.advanceTimersByTime(KEEP_DELETED_MS + 1000);
    await t.mutation(internal.purge.deleted, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect([await exists(pdf), await exists(preview)]).toEqual([false, false]);
  });

  test("the sweep deletes old files no node uses, and keeps the rest", async () => {
    const { t, store, exists, add } = await canvas();
    const used = await store("image/png");
    await add(used, "Kept");
    const unused = await store("image/png");
    vi.advanceTimersByTime(KEEP_UNUSED_FILE_MS + 1000);
    // Too new to sweep: its node may still be on its way.
    const recent = await store("image/png");
    await t.mutation(internal.purge.orphanFiles, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect([await exists(used), await exists(unused), await exists(recent)]).toEqual([true, false, true]);
  });
});
