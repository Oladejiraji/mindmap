import { describe, expect, test } from "vitest";
import { paletteGroups, type SearchResults } from "./palette-items";
import type { Id } from "@convex/dataModel";
import type { Command } from "./types";

const command = (title: string): Command => ({ id: title, title, run: () => {} });
const COMMANDS = [command("Tidy up"), command("Download project")];
const RECENT = Array.from({ length: 7 }, (_, i) => ({ _id: `p${i}` as Id<"projects">, name: `Project ${i}` }));
const FOUND: SearchResults = {
  nodes: [{ _id: "n1", projectId: "t1", type: "document", title: "Team plan", project: "Pricing", snippet: null }] as SearchResults["nodes"],
  projects: [{ _id: "t1", name: "Pricing" }] as SearchResults["projects"],
};
const NOTHING: SearchResults = { nodes: [], projects: [] };

const shape = (groups: ReturnType<typeof paletteGroups>) => groups.map((g) => [g.label, g.items.map((i) => i.key)]);

describe("paletteGroups", () => {
  test("with nothing typed: every command, then the five newest projects", () => {
    const groups = paletteGroups({ query: "", commands: COMMANDS, search: undefined, recentProjects: RECENT });
    expect(shape(groups)).toEqual([
      ["Actions", ["command:Tidy up", "command:Download project"]],
      ["Recent projects", ["project:p0", "project:p1", "project:p2", "project:p3", "project:p4"]],
    ]);
  });

  test("while typing: matching commands (best first), then nodes, then projects", () => {
    const groups = paletteGroups({ query: "p", commands: COMMANDS, search: FOUND, recentProjects: RECENT });
    expect(shape(groups)).toEqual([
      // "project" starts with p; "Tidy up" only has one inside a word.
      ["Actions", ["command:Download project", "command:Tidy up"]],
      ["Nodes", ["node:n1"]],
      ["Projects", ["project:t1"]],
    ]);
  });

  test("lists commands that take you somewhere under Navigation, after the actions", () => {
    const home: Command = { id: "home", title: "Go to Home", group: "navigation", run: () => {} };
    const groups = paletteGroups({ query: "", commands: [home, ...COMMANDS], search: undefined, recentProjects: [] });
    expect(shape(groups)).toEqual([
      ["Actions", ["command:Tidy up", "command:Download project"]],
      ["Navigation", ["command:home"]],
    ]);
  });

  test("leaves out groups with nothing in them", () => {
    const groups = paletteGroups({ query: "team", commands: COMMANDS, search: FOUND, recentProjects: [] });
    expect(groups.map((g) => g.label)).toEqual(["Nodes", "Projects"]);
  });

  test("offers to start a project when nothing matches", () => {
    const groups = paletteGroups({ query: " zebra ", commands: COMMANDS, search: NOTHING, recentProjects: RECENT });
    expect(groups).toEqual([{ label: "Actions", items: [{ kind: "start-chat", key: "start-chat", text: "zebra" }] }]);
  });

  test("doesn't offer it while the search is still loading", () => {
    expect(paletteGroups({ query: "zebra", commands: COMMANDS, search: undefined, recentProjects: [] })).toEqual([]);
  });
});
