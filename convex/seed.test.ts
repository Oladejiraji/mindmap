import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setup } from "./test.helpers";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function seeded() {
  const users = setup();
  await users.t.run((ctx) =>
    ctx.db.insert("users", { tokenIdentifier: "https://auth|alice", email: "alice@example.com" }),
  );
  return users;
}

describe("seed", () => {
  test("a recording is a canvas: documents with text, chats reading them, open as a tab", async () => {
    const { t, alice } = await seeded();
    const { projectId } = await t.mutation(internal.seed.recording, { email: "alice@example.com", project: "pricing" });
    const nodes = await alice.query(api.nodes.list, { projectId });
    const edges = await alice.query(api.edges.list, { projectId });
    const chats = nodes.filter((n) => n.data.type === "chat");
    expect(nodes.some((n) => n.data.type === "document")).toBe(true);
    expect(chats.length).toBeGreaterThan(0);
    // Every connection ends at a chat, and every chat reads something.
    expect(edges.every((e) => chats.some((c) => c._id === e.to))).toBe(true);
    expect(chats.every((c) => edges.some((e) => e.to === c._id))).toBe(true);
    expect((await alice.query(api.tabs.list, {})).map((tab) => tab.project._id)).toEqual([projectId]);
  });

  test("clearing removes it, and everything in it", async () => {
    const { t, alice } = await seeded();
    await t.mutation(internal.seed.recording, { email: "alice@example.com" });
    await t.mutation(internal.seed.clearRecording, { email: "alice@example.com" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await alice.query(api.projects.list, {})).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("nodes").collect())).toEqual([]);
  });

  test("the demo opens every demo project", async () => {
    const { t, alice } = await seeded();
    const { projects } = await t.mutation(internal.seed.demo, { email: "alice@example.com" });
    expect((await alice.query(api.tabs.list, {})).length).toBe(projects);
  });
});
