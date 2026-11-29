import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { newNode, newProject, NOT_FOUND, setup } from "./test.helpers";

async function project() {
  const users = setup();
  const { projectId, chatId } = await newProject(users.alice, "Plan");
  return { ...users, projectId, chatId };
}

describe("projectViews", () => {
  test("saves the node in focus, for the tab and Home too", async () => {
    const { alice, projectId, chatId } = await project();
    await alice.mutation(api.projectViews.save, { projectId, focus: chatId });
    expect(await alice.query(api.projectViews.get, { projectId })).toBe(chatId);
    expect((await alice.query(api.tabs.list, {}))[0].focus).toBe(chatId);
    expect(await alice.query(api.projectViews.mine, {})).toEqual({ [projectId]: chatId });
  });

  test("the canvas saves as no focus", async () => {
    const { alice, projectId, chatId } = await project();
    await alice.mutation(api.projectViews.save, { projectId, focus: chatId });
    await alice.mutation(api.projectViews.save, { projectId, focus: null });
    expect(await alice.query(api.projectViews.get, { projectId })).toBeNull();
    expect(await alice.query(api.projectViews.mine, {})).toEqual({});
  });

  test("a deleted node is no longer the focus, and is again once restored", async () => {
    const { alice, projectId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    await alice.mutation(api.projectViews.save, { projectId, focus: doc });
    await alice.mutation(api.nodes.remove, { nodeIds: [doc] });
    expect(await alice.query(api.projectViews.get, { projectId })).toBeNull();
    await alice.mutation(api.nodes.restore, { nodeIds: [doc] });
    expect(await alice.query(api.projectViews.get, { projectId })).toBe(doc);
  });

  test("ignores a node from another project", async () => {
    const { alice, projectId } = await project();
    const other = await newProject(alice, "Other");
    await alice.mutation(api.projectViews.save, { projectId, focus: other.chatId });
    expect(await alice.query(api.projectViews.get, { projectId })).toBeNull();
  });

  test("views are per person, and only for projects you can open", async () => {
    const { alice, bob, projectId, chatId } = await project();
    await alice.mutation(api.projectViews.save, { projectId, focus: chatId });
    await expect(bob.mutation(api.projectViews.save, { projectId, focus: null })).rejects.toMatchObject(NOT_FOUND);
    await expect(bob.query(api.projectViews.get, { projectId })).rejects.toMatchObject(NOT_FOUND);
    expect(await bob.query(api.projectViews.mine, {})).toEqual({});
  });

  test("deleting a project removes its views", async () => {
    const { t, alice, projectId, chatId } = await project();
    await alice.mutation(api.projectViews.save, { projectId, focus: chatId });
    await alice.mutation(api.projects.remove, { projectId });
    expect(await t.run((ctx) => ctx.db.query("projectViews").collect())).toEqual([]);
  });
});
