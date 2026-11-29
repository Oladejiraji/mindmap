import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { code, newNode, newProject, NOT_FOUND, setup } from "./test.helpers";

async function project() {
  const users = setup();
  const { projectId, chatId } = await newProject(users.alice, "Plan");
  return { ...users, projectId, chatId };
}

describe("nodes", () => {
  test("a new project starts with one chat", async () => {
    const { alice, projectId } = await project();
    const nodes = await alice.query(api.nodes.list, { projectId });
    expect(nodes.map((n) => n.data)).toEqual([{ type: "chat" }]);
  });

  test("each type makes its own rows", async () => {
    const { t, alice, projectId, chatId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    expect(await alice.query(api.documents.get, { nodeId: doc })).toEqual({ content: "", version: 0 });
    const chats = await t.run((ctx) => ctx.db.query("chats").collect());
    expect(chats.map((c) => c.nodeId)).toEqual([chatId]);
  });

  test("saving a document bumps its version", async () => {
    const { alice, projectId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    expect(await alice.mutation(api.documents.save, { nodeId: doc, content: "Hello" })).toBe(1);
    expect(await alice.mutation(api.documents.save, { nodeId: doc, content: "Hello again" })).toBe(2);
    expect(await alice.query(api.documents.get, { nodeId: doc })).toEqual({ content: "Hello again", version: 2 });
  });

  test("a chat has no document", async () => {
    const { alice, chatId } = await project();
    await expect(alice.query(api.documents.get, { nodeId: chatId })).rejects.toThrow("Not a document");
  });

  test("moves several nodes at once, resizes and renames", async () => {
    const { alice, projectId, chatId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    await alice.mutation(api.nodes.move, {
      moves: [
        { nodeId: chatId, position: { x: 10, y: 20 } },
        { nodeId: doc, position: { x: 300, y: 20 } },
      ],
    });
    await alice.mutation(api.nodes.resize, { nodeId: doc, size: { width: 400, height: 300 } });
    await alice.mutation(api.nodes.rename, { nodeId: doc, title: "  Brief  " });
    const node = await alice.query(api.nodes.get, { nodeId: doc });
    expect(node).toMatchObject({ position: { x: 300, y: 20 }, size: { width: 400, height: 300 }, title: "Brief" });

    await alice.mutation(api.nodes.resize, { nodeId: doc, size: { width: 380, height: 300 }, position: { x: 280, y: 20 } });
    expect(await alice.query(api.nodes.get, { nodeId: doc })).toMatchObject({ position: { x: 280, y: 20 } });

    await alice.mutation(api.nodes.resize, { nodeId: doc, size: null });
    expect((await alice.query(api.nodes.get, { nodeId: doc })).size).toBeUndefined();
  });

  test("refuses positions and sizes out of range", async () => {
    const { alice, chatId } = await project();
    await expect(
      alice.mutation(api.nodes.move, { moves: [{ nodeId: chatId, position: { x: Infinity, y: 0 } }] }),
    ).rejects.toThrow("out of range");
    await expect(alice.mutation(api.nodes.resize, { nodeId: chatId, size: { width: 1, height: 1 } })).rejects.toThrow(
      "out of range",
    );
  });

  test("can't move nodes from two projects at once", async () => {
    const { alice, chatId } = await project();
    const other = await newProject(alice, "Other");
    await expect(
      alice.mutation(api.nodes.move, {
        moves: [
          { nodeId: chatId, position: { x: 0, y: 0 } },
          { nodeId: other.chatId, position: { x: 0, y: 0 } },
        ],
      }),
    ).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("dropping markdown files", () => {
  const at = (x: number) => ({ x, y: 0 });

  test("each file becomes a document with its text", async () => {
    const { alice, projectId } = await project();
    const ids = await alice.mutation(api.nodes.importDocuments, {
      projectId,
      documents: [
        { title: "Plan", content: "# Plan\n\nShip it.", position: at(0) },
        { title: "Notes", content: "- one", position: at(400) },
      ],
    });
    expect(ids).toHaveLength(2);
    const nodes = await alice.query(api.nodes.list, { projectId });
    expect(nodes.filter((n) => n.data.type === "document").map((n) => n.title)).toEqual(["Plan", "Notes"]);
    expect(await alice.query(api.documents.get, { nodeId: ids[0] })).toEqual({ content: "# Plan\n\nShip it.", version: 1 });
  });

  test("a blank or long name is cut to fit, never refused", async () => {
    const { alice, projectId } = await project();
    const [blank, long] = await alice.mutation(api.nodes.importDocuments, {
      projectId,
      documents: [
        { title: "  ", content: "x", position: at(0) },
        { title: "a".repeat(300), content: "y", position: at(400) },
      ],
    });
    const nodes = await alice.query(api.nodes.list, { projectId });
    expect(nodes.find((n) => n._id === blank)?.title).toBe("Untitled");
    expect(nodes.find((n) => n._id === long)?.title).toHaveLength(120);
  });

  test("all or nothing: a file that's too long adds none", async () => {
    const { alice, projectId } = await project();
    await expect(
      alice.mutation(api.nodes.importDocuments, {
        projectId,
        documents: [
          { title: "Fine", content: "ok", position: at(0) },
          { title: "Huge", content: "x".repeat(200_001), position: at(400) },
        ],
      }),
    ).rejects.toThrow();
    const nodes = await alice.query(api.nodes.list, { projectId });
    expect(nodes.filter((n) => n.data.type === "document")).toEqual([]);
  });

  test("not into someone else's project", async () => {
    const { bob, projectId } = await project();
    await expect(
      bob.mutation(api.nodes.importDocuments, { projectId, documents: [{ title: "x", content: "y", position: at(0) }] }),
    ).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("connections", () => {
  test("a document connects into a chat", async () => {
    const { alice, projectId, chatId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    const edgeId = await alice.mutation(api.edges.connect, { from: doc, to: chatId });
    expect(await alice.query(api.edges.list, { projectId })).toMatchObject([{ _id: edgeId, from: doc, to: chatId }]);
  });

  test("a node can be made already connected from another", async () => {
    const { alice, projectId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    const chat = await alice.mutation(api.nodes.create, {
      projectId,
      type: "chat",
      position: { x: 400, y: 0 },
      connectFrom: doc,
    });
    expect(await alice.query(api.edges.list, { projectId })).toMatchObject([{ from: doc, to: chat }]);
  });

  test("if that connection isn't allowed, no node is made", async () => {
    const { alice, projectId, chatId } = await project();
    const before = await alice.query(api.nodes.list, { projectId });
    await expect(
      alice.mutation(api.nodes.create, { projectId, type: "document", position: { x: 0, y: 0 }, connectFrom: chatId }),
    ).rejects.toMatchObject(code("CANNOT_RECEIVE"));
    expect(await alice.query(api.nodes.list, { projectId })).toEqual(before);
  });

  test("only types that receive can be connected into", async () => {
    const { alice, projectId, chatId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    await expect(alice.mutation(api.edges.connect, { from: chatId, to: doc })).rejects.toMatchObject(
      code("CANNOT_RECEIVE"),
    );
  });

  test("no connecting a node to itself, or twice", async () => {
    const { alice, projectId, chatId } = await project();
    await expect(alice.mutation(api.edges.connect, { from: chatId, to: chatId })).rejects.toMatchObject(
      code("SELF_CONNECTION"),
    );
    const doc = await newNode(alice, projectId, "document", "Notes");
    await alice.mutation(api.edges.connect, { from: doc, to: chatId });
    await expect(alice.mutation(api.edges.connect, { from: doc, to: chatId })).rejects.toMatchObject(
      code("ALREADY_CONNECTED"),
    );
  });

  test("chats chain, but never in a loop", async () => {
    const { alice, projectId, chatId: a } = await project();
    const b = await newNode(alice, projectId, "chat", "B");
    const c = await newNode(alice, projectId, "chat", "C");
    await alice.mutation(api.edges.connect, { from: a, to: b });
    await alice.mutation(api.edges.connect, { from: b, to: c });
    await expect(alice.mutation(api.edges.connect, { from: c, to: a })).rejects.toMatchObject(code("CYCLE"));
  });

  test("no connections across projects", async () => {
    const { alice, projectId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    const other = await newProject(alice, "Other");
    await expect(alice.mutation(api.edges.connect, { from: doc, to: other.chatId })).rejects.toMatchObject(NOT_FOUND);
  });

  test("a disconnected connection comes back with restore, unless it would now loop", async () => {
    const { alice, projectId, chatId: a } = await project();
    const b = await newNode(alice, projectId, "chat", "B");
    const ab = await alice.mutation(api.edges.connect, { from: a, to: b });
    await alice.mutation(api.edges.disconnect, { edgeId: ab });
    expect(await alice.query(api.edges.list, { projectId })).toEqual([]);
    expect(await alice.mutation(api.edges.restore, { edgeId: ab })).toBe(true);

    await alice.mutation(api.edges.disconnect, { edgeId: ab });
    await alice.mutation(api.edges.connect, { from: b, to: a });
    expect(await alice.mutation(api.edges.restore, { edgeId: ab })).toBe(false);
  });
});

describe("delete and restore", () => {
  test("deleting a node takes its connections; restoring brings both back with the same ids", async () => {
    const { alice, projectId, chatId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    const edgeId = await alice.mutation(api.edges.connect, { from: doc, to: chatId });

    expect(await alice.mutation(api.nodes.remove, { nodeIds: [doc] })).toEqual([doc]);
    expect((await alice.query(api.nodes.list, { projectId })).map((n) => n._id)).toEqual([chatId]);
    expect(await alice.query(api.edges.list, { projectId })).toEqual([]);
    await expect(alice.query(api.nodes.get, { nodeId: doc })).rejects.toMatchObject(NOT_FOUND);

    await alice.mutation(api.nodes.restore, { nodeIds: [doc] });
    expect((await alice.query(api.nodes.list, { projectId })).map((n) => n._id).sort()).toEqual([chatId, doc].sort());
    expect((await alice.query(api.edges.list, { projectId })).map((e) => e._id)).toEqual([edgeId]);
  });

  test("a connection removed before the delete stays removed after restore", async () => {
    const { alice, projectId, chatId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    const edgeId = await alice.mutation(api.edges.connect, { from: doc, to: chatId });
    await alice.mutation(api.edges.disconnect, { edgeId });
    await alice.mutation(api.nodes.remove, { nodeIds: [doc] });
    await alice.mutation(api.nodes.restore, { nodeIds: [doc] });
    expect(await alice.query(api.edges.list, { projectId })).toEqual([]);
  });

  test("a connection to a node that's still deleted waits until that one is restored", async () => {
    const { alice, projectId, chatId } = await project();
    const doc = await newNode(alice, projectId, "document", "Notes");
    await alice.mutation(api.edges.connect, { from: doc, to: chatId });
    await alice.mutation(api.nodes.remove, { nodeIds: [doc] });
    await alice.mutation(api.nodes.remove, { nodeIds: [chatId] });
    await alice.mutation(api.nodes.restore, { nodeIds: [doc] });
    expect(await alice.query(api.edges.list, { projectId })).toEqual([]);
  });
});
