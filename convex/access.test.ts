import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { newNode, newProject, NOT_FOUND, setup, UNAUTHORIZED } from "./test.helpers";

/*
 * Convex has no row-level security, so every function reaches a row
 * through lib/access. These pin that down: someone else gets NOT_FOUND
 * (they can't even learn the row exists) and nothing changes; a
 * signed-out caller is refused.
 */

async function alicesProject() {
  const users = setup();
  const { alice } = users;
  const { projectId, chatId } = await newProject(alice, "Alice's project");
  const docId = await newNode(alice, projectId, "document", "Secret notes");
  await alice.mutation(api.documents.save, { nodeId: docId, content: "Alice's secret" });
  const edgeId = await alice.mutation(api.edges.connect, { from: docId, to: chatId });
  const groupId = await alice.mutation(api.groups.create, { nodeIds: [docId] });
  return { ...users, projectId, chatId, docId, edgeId, groupId };
}

type Fixture = Awaited<ReturnType<typeof alicesProject>>;
type Caller = Fixture["bob"];

/** Every public function that takes a project's row, called on Alice's rows. */
const calls: [string, (user: Caller, f: Fixture) => Promise<unknown>][] = [
  ["projects.get", (u, f) => u.query(api.projects.get, { projectId: f.projectId })],
  ["projects.rename", (u, f) => u.mutation(api.projects.rename, { projectId: f.projectId, name: "Mine" })],
  ["projects.remove", (u, f) => u.mutation(api.projects.remove, { projectId: f.projectId })],
  ["nodes.list", (u, f) => u.query(api.nodes.list, { projectId: f.projectId })],
  ["nodes.get", (u, f) => u.query(api.nodes.get, { nodeId: f.docId })],
  [
    "nodes.create",
    (u, f) => u.mutation(api.nodes.create, { projectId: f.projectId, type: "chat", position: { x: 0, y: 0 } }),
  ],
  ["nodes.move", (u, f) => u.mutation(api.nodes.move, { moves: [{ nodeId: f.docId, position: { x: 9, y: 9 } }] })],
  ["nodes.resize", (u, f) => u.mutation(api.nodes.resize, { nodeId: f.docId, size: null })],
  ["nodes.rename", (u, f) => u.mutation(api.nodes.rename, { nodeId: f.docId, title: "Mine" })],
  ["nodes.remove", (u, f) => u.mutation(api.nodes.remove, { nodeIds: [f.docId] })],
  ["nodes.restore", (u, f) => u.mutation(api.nodes.restore, { nodeIds: [f.docId] })],
  ["edges.list", (u, f) => u.query(api.edges.list, { projectId: f.projectId })],
  ["edges.connect", (u, f) => u.mutation(api.edges.connect, { from: f.groupId, to: f.chatId })],
  ["edges.disconnect", (u, f) => u.mutation(api.edges.disconnect, { edgeId: f.edgeId })],
  ["edges.restore", (u, f) => u.mutation(api.edges.restore, { edgeId: f.edgeId })],
  ["groups.create", (u, f) => u.mutation(api.groups.create, { nodeIds: [f.chatId] })],
  ["groups.addMembers", (u, f) => u.mutation(api.groups.addMembers, { groupId: f.groupId, nodeIds: [f.chatId] })],
  ["groups.removeMembers", (u, f) => u.mutation(api.groups.removeMembers, { groupId: f.groupId, nodeIds: [f.docId] })],
  ["groups.ungroup", (u, f) => u.mutation(api.groups.ungroup, { groupId: f.groupId })],
  ["groups.regroup", (u, f) => u.mutation(api.groups.regroup, { groupId: f.groupId, nodeIds: [f.docId] })],
  ["groups.setLook", (u, f) => u.mutation(api.groups.setLook, { groupId: f.groupId, look: "box" })],
  ["groups.move", (u, f) => u.mutation(api.groups.move, { groupId: f.groupId, delta: { x: 1, y: 1 } })],
  ["documents.get", (u, f) => u.query(api.documents.get, { nodeId: f.docId })],
  ["documents.save", (u, f) => u.mutation(api.documents.save, { nodeId: f.docId, content: "Mine" })],
  ["messages.listByNode", (u, f) => u.query(api.messages.listByNode, { nodeId: f.chatId })],
  ["chat.send", (u, f) => u.mutation(api.chat.send, { nodeId: f.chatId, content: "Mine now" })],
  ["chat.retry", (u, f) => u.mutation(api.chat.retry, { nodeId: f.chatId })],
  ["chat.stop", (u, f) => u.mutation(api.chat.stop, { nodeId: f.chatId })],
  ["exports.node", (u, f) => u.query(api.exports.node, { nodeId: f.docId })],
  ["exports.project", (u, f) => u.query(api.exports.project, { projectId: f.projectId })],
  ["tabs.open", (u, f) => u.mutation(api.tabs.open, { projectId: f.projectId })],
  ["projectViews.get", (u, f) => u.query(api.projectViews.get, { projectId: f.projectId })],
  ["projectViews.save", (u, f) => u.mutation(api.projectViews.save, { projectId: f.projectId, focus: null })],
];

/** Everything in Alice's project, to check that a refused call changed nothing. */
async function snapshot({ t }: Fixture) {
  return await t.run(async (ctx) => ({
    projects: await ctx.db.query("projects").collect(),
    nodes: await ctx.db.query("nodes").collect(),
    edges: await ctx.db.query("edges").collect(),
    documents: await ctx.db.query("documents").collect(),
  }));
}

describe("access", () => {
  test.each(calls)("%s: someone else gets NOT_FOUND and nothing changes", async (_, call) => {
    const fixture = await alicesProject();
    const before = await snapshot(fixture);
    await expect(call(fixture.bob, fixture)).rejects.toMatchObject(NOT_FOUND);
    expect(await snapshot(fixture)).toEqual(before);
  });

  test.each(calls)("%s: refused when signed out", async (_, call) => {
    const fixture = await alicesProject();
    await expect(call(fixture.t as unknown as Caller, fixture)).rejects.toMatchObject(UNAUTHORIZED);
  });

  test("lists only show your own", async () => {
    const { bob } = await alicesProject();
    expect(await bob.query(api.projects.list, {})).toEqual([]);
    expect(await bob.query(api.tabs.list, {})).toEqual([]);
  });

  test("a deleted node reads as empty and can't be changed, only restored", async () => {
    const { alice, bob, docId } = await alicesProject();
    await alice.mutation(api.nodes.remove, { nodeIds: [docId] });
    // Empty, not an error: its open view reruns this once before it unsubscribes.
    expect(await alice.query(api.documents.get, { nodeId: docId })).toBeNull();
    await expect(bob.query(api.documents.get, { nodeId: docId })).rejects.toMatchObject(NOT_FOUND);
    await expect(alice.mutation(api.nodes.rename, { nodeId: docId, title: "Back" })).rejects.toMatchObject(NOT_FOUND);
    await alice.mutation(api.nodes.restore, { nodeIds: [docId] });
    expect(await alice.query(api.documents.get, { nodeId: docId })).toMatchObject({ content: "Alice's secret" });
  });
});
