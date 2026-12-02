import { describe, expect, test } from "vitest";
import { paletteGroups, type SearchResults } from "./palette-items";
import type { Id } from "@convex/dataModel";
import type { Command } from "./types";

const command = (title: string): Command => ({ id: title, title, run: () => {} });
const COMMANDS = [command("Tidy up"), command("Download project")];
const RECENT = Array.from({ length: 7 }, (_, i) => ({ _id: `p${i}` as Id<"projects">, name: `Project ${i}` }));
const node = (id: string, type: SearchResults["nodes"][number]["type"], title: string) =>
  ({ _id: id, projectId: "t1", type, title, project: "Pricing", snippet: null }) as SearchResults["nodes"][number];
const FOUND: SearchResults = {
  nodes: [node("n1", "document", "Team plan"), node("n2", "chat", "Team seats"), node("n3", "group", "Team")],
  projects: [{ _id: "t1", name: "Pricing" }] as SearchResults["projects"],
};
const NOTHING: SearchResults = { nodes: [], projects: [] };
const home: Command = { id: "home", title: "Go to Home", group: "navigation", run: () => {} };

const shape = (groups: ReturnType<typeof paletteGroups>) => groups.map((g) => [g.label, g.items.map((i) => i.key)]);

describe("paletteGroups", () => {
  test("with nothing typed: every command, then the five newest projects", () => {
    const groups = paletteGroups({ query: "", commands: COMMANDS, search: undefined, recentProjects: RECENT });
    expect(shape(groups)).toEqual([
      ["Actions", ["command:Tidy up", "command:Download project"]],
      ["Recent projects", ["project:p0", "project:p1", "project:p2", "project:p3", "project:p4"]],
    ]);
  });

  test("while typing: matching commands (best first), then chats, documents, groups, projects", () => {
    const groups = paletteGroups({ query: "p", commands: COMMANDS, search: FOUND, recentProjects: RECENT });
    expect(shape(groups)).toEqual([
      // "project" starts with p; "Tidy up" only has one inside a word.
      ["Actions", ["command:Download project", "command:Tidy up"]],
      ["Chats", ["node:n2"]],
      ["Documents", ["node:n1"]],
      ["Groups", ["node:n3"]],
      ["Projects", ["project:t1"]],
    ]);
  });

  test("lists commands that take you somewhere under Navigation, after the actions", () => {
    const groups = paletteGroups({ query: "", commands: [home, ...COMMANDS], search: undefined, recentProjects: [] });
    expect(shape(groups)).toEqual([
      ["Actions", ["command:Tidy up", "command:Download project"]],
      ["Navigation", ["command:home"]],
    ]);
  });

  test("found images and PDFs show as Files, under All and the Files filter", () => {
    const search = { nodes: [node("i1", "image", "Team photo"), node("p1", "pdf", "Team brief")], projects: [] };
    const args = { query: "team", commands: [], search, recentProjects: [] };
    expect(shape(paletteGroups(args))).toEqual([["Files", ["node:i1", "node:p1"]]]);
    expect(shape(paletteGroups({ ...args, filter: "file" }))).toEqual([["Files", ["node:i1", "node:p1"]]]);
    expect(paletteGroups({ ...args, filter: "document" })).toEqual([]);
  });

  test("linked docs show with documents, in search and in recent", () => {
    const search = { nodes: [node("d1", "document", "Team plan"), node("l1", "linkedDoc", "Team resume")], projects: [] };
    expect(shape(paletteGroups({ query: "team", commands: [], search, recentProjects: [], filter: "document" }))).toEqual([
      ["Documents", ["node:d1", "node:l1"]],
    ]);
    const recent = [node("l2", "linkedDoc", "Resume"), node("i2", "image", "Logo")];
    const args = { query: "", commands: [], search: undefined, recentProjects: [], recentNodes: recent };
    expect(shape(paletteGroups({ ...args, filter: "document" }))).toEqual([["Recent documents", ["node:l2"]]]);
    expect(shape(paletteGroups({ ...args, filter: "file" }))).toEqual([["Recent files", ["node:i2"]]]);
  });

  test("leaves out groups with nothing in them", () => {
    const groups = paletteGroups({ query: "team", commands: COMMANDS, search: FOUND, recentProjects: [] });
    expect(groups.map((g) => g.label)).toEqual(["Chats", "Documents", "Groups", "Projects"]);
  });

  test("each filter keeps one kind of thing; groups only show under All", () => {
    const args = { query: "p", commands: [home, ...COMMANDS], search: FOUND, recentProjects: [] };
    const labels = (filter: "chat" | "document" | "file" | "project" | "command") =>
      paletteGroups({ ...args, filter }).map((g) => g.label);
    expect(labels("chat")).toEqual(["Chats"]);
    expect(labels("document")).toEqual(["Documents"]);
    expect(labels("file")).toEqual([]);
    expect(labels("project")).toEqual(["Projects"]);
    expect(labels("command")).toEqual(["Actions"]);
  });

  test("Commands holds actions and navigation", () => {
    const groups = paletteGroups({ query: "", commands: [home, ...COMMANDS], search: undefined, recentProjects: RECENT, filter: "command" });
    expect(groups.map((g) => g.label)).toEqual(["Actions", "Navigation"]);
  });

  test("with nothing typed, Chats and Documents show recent ones, which All leaves out", () => {
    const recent = [node("r1", "document", "Plans"), node("r2", "document", "Notes")];
    const args = { query: "", commands: COMMANDS, search: undefined, recentProjects: [], recentNodes: recent };
    expect(shape(paletteGroups({ ...args, filter: "document" }))).toEqual([["Recent documents", ["node:r1", "node:r2"]]]);
    expect(paletteGroups(args).map((g) => g.label)).toEqual(["Actions"]);
  });

  test("offers to start a project when nothing matches", () => {
    const groups = paletteGroups({ query: " zebra ", commands: COMMANDS, search: NOTHING, recentProjects: RECENT });
    expect(groups).toEqual([{ label: "Actions", items: [{ kind: "start-chat", key: "start-chat", text: "zebra" }] }]);
  });

  test("offers it under Commands only when nothing matches at all", () => {
    const args = { commands: COMMANDS, recentProjects: [], filter: "command" as const };
    expect(paletteGroups({ ...args, query: "zebra", search: NOTHING })[0].items[0].kind).toBe("start-chat");
    // Nodes matched, so no offer, even though Commands has nothing.
    expect(paletteGroups({ ...args, query: "team", search: FOUND })).toEqual([]);
  });

  test("doesn't offer it while the search is still loading", () => {
    expect(paletteGroups({ query: "zebra", commands: COMMANDS, search: undefined, recentProjects: [] })).toEqual([]);
  });
});
