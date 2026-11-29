import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { modules } from "./test.setup";
import { newProject } from "./test.helpers";

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return { t, alice: t.withIdentity({ subject: "alice" }), bob: t.withIdentity({ subject: "bob" }) };
}

const names = (tabs: { project: { name: string } }[]) => tabs.map((tab) => tab.project.name);

describe("tabs", () => {
  test("making a project doesn't open its tab: going to it does", async () => {
    const { alice } = setup();
    const { projectId } = await alice.mutation(api.projects.create, { name: "Quiet" });
    expect(await alice.query(api.tabs.list, {})).toEqual([]);
    await alice.mutation(api.tabs.open, { projectId });
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["Quiet"]);
  });

  test("a new project, once gone to, opens as the last tab", async () => {
    const { alice } = setup();
    await newProject(alice, "First");
    await newProject(alice, "Second");
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["First", "Second"]);
  });

  test("opening an open project doesn't add another tab or move it", async () => {
    const { alice } = setup();
    const { projectId } = await newProject(alice, "First");
    await newProject(alice, "Second");
    await alice.mutation(api.tabs.open, { projectId });
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["First", "Second"]);
  });

  test("closing a tab keeps the project, and reopening puts it at the end", async () => {
    const { alice } = setup();
    const { projectId } = await newProject(alice, "First");
    await newProject(alice, "Second");

    await alice.mutation(api.tabs.close, { projectId });
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["Second"]);
    expect(await alice.query(api.projects.list, {})).toHaveLength(2);

    await alice.mutation(api.tabs.open, { projectId });
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["Second", "First"]);
  });

  test("reorder puts tabs in the given order; ones left out follow", async () => {
    const { alice } = setup();
    const a = await newProject(alice, "A");
    const b = await newProject(alice, "B");
    await newProject(alice, "C");
    await alice.mutation(api.tabs.reorder, { projectIds: [b.projectId, a.projectId] });
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["B", "A", "C"]);
    // A new tab still lands at the end.
    await newProject(alice, "D");
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["B", "A", "C", "D"]);
  });

  test("pinning moves a tab to the end of the pinned ones; unpinning to the start of the rest", async () => {
    const { alice } = setup();
    await newProject(alice, "A");
    const b = await newProject(alice, "B");
    const c = await newProject(alice, "C");
    await alice.mutation(api.tabs.togglePin, { projectId: c.projectId });
    await alice.mutation(api.tabs.togglePin, { projectId: b.projectId });
    const tabs = await alice.query(api.tabs.list, {});
    expect(names(tabs)).toEqual(["C", "B", "A"]);
    expect(tabs.map((t) => t.pinned)).toEqual([true, true, false]);

    // Unpinning puts it first among the unpinned tabs, next to where it was.
    await alice.mutation(api.tabs.togglePin, { projectId: c.projectId });
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["B", "C", "A"]);
    expect((await alice.query(api.tabs.list, {})).map((t) => t.pinned)).toEqual([true, false, false]);
  });

  test("deleting a project removes its tab", async () => {
    const { alice } = setup();
    const { projectId } = await newProject(alice, "First");
    await alice.mutation(api.projects.remove, { projectId });
    expect(await alice.query(api.tabs.list, {})).toEqual([]);
  });

  test("you can't open someone else's project, and tabs are your own", async () => {
    const { alice, bob } = setup();
    const { projectId } = await newProject(alice, "Alice's");
    await expect(bob.mutation(api.tabs.open, { projectId })).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
    expect(await bob.query(api.tabs.list, {})).toEqual([]);
    // Closing someone else's tab does nothing.
    await bob.mutation(api.tabs.close, { projectId });
    expect(names(await alice.query(api.tabs.list, {}))).toEqual(["Alice's"]);
  });
});
