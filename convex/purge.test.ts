import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { KEEP_DELETED_MS } from "./purge";
import { newNode, newProject, setup } from "./test.helpers";

/*
 * Rows removed for good: nodes deleted long enough ago (with their type's
 * rows and connections), and everything left of a deleted project.
 */

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function project() {
  const users = setup();
  const { alice, t } = users;
  const { projectId, chatId } = await newProject(alice, "Plan");
  const docId = await newNode(alice, projectId, "document", "Notes");
  await alice.mutation(api.edges.connect, { from: docId, to: chatId });
  const chat = await t.run((ctx) => ctx.db.query("chats").first());
  await t.run((ctx) =>
    ctx.db.insert("messages", { projectId, chatId: chat!._id, role: "user", content: "Hi", index: 0 }),
  );
  return { ...users, projectId, chatId, docId };
}

/** How many rows each table has. */
async function counts({ t }: ReturnType<typeof setup>) {
  return await t.run(async (ctx) => {
    const tables = ["projects", "nodes", "edges", "documents", "chats", "messages"] as const;
    const entries = await Promise.all(tables.map(async (table) => [table, (await ctx.db.query(table).collect()).length]));
    return Object.fromEntries(entries);
  });
}

/** Makes a deleted node's deletion as old as given, with the connections deleted with it. */
async function age(t: ReturnType<typeof setup>["t"], nodeId: Id<"nodes">, ms: number) {
  await t.run(async (ctx) => {
    const node = (await ctx.db.get(nodeId))!;
    const deletedAt = node.deletedAt! - ms;
    await ctx.db.patch(nodeId, { deletedAt });
    for (const edge of await ctx.db.query("edges").collect()) {
      if (edge.deletedAt === node.deletedAt) await ctx.db.patch(edge._id, { deletedAt });
    }
  });
}

describe("purge", () => {
  test("removes nodes deleted long enough ago, with their rows and connections", async () => {
    const fixture = await project();
    const { t, alice, chatId, docId } = fixture;
    await alice.mutation(api.nodes.remove, { nodeIds: [docId, chatId] });
    await age(t, docId, KEEP_DELETED_MS + 1000);
    await age(t, chatId, KEEP_DELETED_MS + 1000);

    await t.mutation(internal.purge.deleted, {});
    expect(await counts(fixture)).toEqual({ projects: 1, nodes: 0, edges: 0, documents: 0, chats: 0, messages: 0 });
  });

  test("keeps recently deleted nodes, so they can still be restored", async () => {
    const fixture = await project();
    const { t, alice, docId } = fixture;
    await alice.mutation(api.nodes.remove, { nodeIds: [docId] });
    await t.mutation(internal.purge.deleted, {});
    expect(await counts(fixture)).toMatchObject({ nodes: 2, edges: 1, documents: 1 });
  });

  test("a deleted project leaves nothing behind", async () => {
    const fixture = await project();
    const { t, alice, projectId } = fixture;
    await alice.mutation(api.projects.remove, { projectId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await counts(fixture)).toEqual({ projects: 0, nodes: 0, edges: 0, documents: 0, chats: 0, messages: 0 });
  });
});
