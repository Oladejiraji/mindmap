import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { code, newNode, newProject, setup } from "./test.helpers";

async function grouped() {
  const users = setup();
  const { alice } = users;
  const { projectId, chatId } = await newProject(alice, "Plan");
  const a = await newNode(alice, projectId, "document", "A", 100);
  const b = await newNode(alice, projectId, "document", "B", 300);
  const groupId = await alice.mutation(api.groups.create, { nodeIds: [a, b], title: "Sources" });
  return { ...users, projectId, chatId, a, b, groupId };
}

const node = (user: ReturnType<typeof setup>["alice"], nodeId: Id<"nodes">) => user.query(api.nodes.get, { nodeId });

describe("groups", () => {
  test("a group is a node its members point to, placed above them by default", async () => {
    const { alice, a, b, groupId } = await grouped();
    expect(await node(alice, groupId)).toMatchObject({
      title: "Sources",
      data: { type: "group", look: "loose" },
      position: { x: 100, y: -48 },
    });
    expect((await node(alice, a)).groupId).toBe(groupId);
    expect((await node(alice, b)).groupId).toBe(groupId);
  });

  test("no nesting, and a node is in one group at most", async () => {
    const { alice, projectId, a, groupId } = await grouped();
    const c = await newNode(alice, projectId, "document", "C");
    await expect(alice.mutation(api.groups.create, { nodeIds: [groupId, c] })).rejects.toMatchObject(
      code("NESTED_GROUP"),
    );
    await expect(alice.mutation(api.groups.create, { nodeIds: [a, c] })).rejects.toMatchObject(code("ALREADY_GROUPED"));
  });

  test("moving the group moves every member by the same amount", async () => {
    const { alice, a, b, groupId } = await grouped();
    await alice.mutation(api.groups.move, { groupId, delta: { x: 10, y: 5 } });
    expect((await node(alice, groupId)).position).toEqual({ x: 110, y: -43 });
    expect((await node(alice, a)).position).toEqual({ x: 110, y: 5 });
    expect((await node(alice, b)).position).toEqual({ x: 310, y: 5 });
  });

  test("members can be added and taken out", async () => {
    const { alice, projectId, a, groupId } = await grouped();
    const c = await newNode(alice, projectId, "document", "C");
    await alice.mutation(api.groups.addMembers, { groupId, nodeIds: [c] });
    expect((await node(alice, c)).groupId).toBe(groupId);
    await alice.mutation(api.groups.removeMembers, { groupId, nodeIds: [a] });
    expect((await node(alice, a)).groupId).toBeUndefined();
  });

  test("its look can change", async () => {
    const { alice, groupId } = await grouped();
    await alice.mutation(api.groups.setLook, { groupId, look: "stack" });
    expect((await node(alice, groupId)).data).toEqual({ type: "group", look: "stack" });
  });

  test("a group is a source, not a receiver", async () => {
    const { alice, chatId, groupId } = await grouped();
    await alice.mutation(api.edges.connect, { from: groupId, to: chatId });
    await expect(alice.mutation(api.edges.connect, { from: chatId, to: groupId })).rejects.toMatchObject(
      code("CANNOT_RECEIVE"),
    );
  });

  test("ungrouping keeps the members; regroup undoes it", async () => {
    const { alice, projectId, a, b, groupId } = await grouped();
    const members = await alice.mutation(api.groups.ungroup, { groupId });
    expect(members.sort()).toEqual([a, b].sort());
    const ids = (await alice.query(api.nodes.list, { projectId })).map((n) => n._id);
    expect(ids).not.toContain(groupId);
    expect(ids).toEqual(expect.arrayContaining([a, b]));
    expect((await node(alice, a)).groupId).toBeUndefined();

    await alice.mutation(api.groups.regroup, { groupId, nodeIds: members });
    expect((await node(alice, a)).groupId).toBe(groupId);
  });

  test("deleting a group deletes its members; restoring brings them and their connections back", async () => {
    const { alice, projectId, chatId, a, b, groupId } = await grouped();
    const edgeId = await alice.mutation(api.edges.connect, { from: a, to: chatId });
    const deleted = await alice.mutation(api.nodes.remove, { nodeIds: [groupId] });
    expect(deleted.sort()).toEqual([groupId, a, b].sort());
    expect((await alice.query(api.nodes.list, { projectId })).map((n) => n._id)).toEqual([chatId]);

    await alice.mutation(api.nodes.restore, { nodeIds: [groupId] });
    expect((await alice.query(api.nodes.list, { projectId })).map((n) => n._id).sort()).toEqual(
      [chatId, groupId, a, b].sort(),
    );
    expect((await alice.query(api.edges.list, { projectId })).map((e) => e._id)).toEqual([edgeId]);
    expect((await node(alice, a)).groupId).toBe(groupId);
  });

  test("a member deleted on its own before the group stays deleted when the group comes back", async () => {
    const { alice, projectId, a, b, groupId } = await grouped();
    await alice.mutation(api.nodes.remove, { nodeIds: [a] });
    await alice.mutation(api.nodes.remove, { nodeIds: [groupId] });
    await alice.mutation(api.nodes.restore, { nodeIds: [groupId] });
    const ids = (await alice.query(api.nodes.list, { projectId })).map((n) => n._id);
    expect(ids).toEqual(expect.arrayContaining([groupId, b]));
    expect(ids).not.toContain(a);
  });

  test("a member restored without its group leaves it", async () => {
    const { alice, a, groupId } = await grouped();
    await alice.mutation(api.nodes.remove, { nodeIds: [groupId] });
    await alice.mutation(api.nodes.restore, { nodeIds: [a] });
    expect((await node(alice, a)).groupId).toBeUndefined();
  });
});
