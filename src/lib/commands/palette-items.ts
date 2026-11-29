import type { FunctionReturnType } from "convex/server";
import type { api } from "@convex/api";
import type { Id } from "@convex/dataModel";
import { matchCommands } from "./match";
import type { Command, CommandGroup } from "./types";

/*
 * What the palette lists, in groups. With nothing typed: the commands for
 * where you are (actions, then navigation), then your recent projects.
 * While typing: the commands that match, then the nodes and projects the
 * search found. When nothing
 * matches at all, it offers to start a project with what you typed.
 */

export type SearchResults = FunctionReturnType<typeof api.search.search>;
type Project = { _id: Id<"projects">; name: string };

export type PaletteItem =
  | { kind: "command"; key: string; command: Command }
  | { kind: "node"; key: string; node: SearchResults["nodes"][number] }
  | { kind: "project"; key: string; project: Project }
  | { kind: "start-chat"; key: string; text: string };

export type PaletteGroup = { label: string; items: PaletteItem[] };

const RECENT_PROJECTS = 5;

export function paletteGroups({
  query,
  commands,
  search,
  recentProjects,
}: {
  query: string;
  commands: readonly Command[];
  /** The search's results for `query`; undefined while they load. */
  search: SearchResults | undefined;
  /** Newest first. */
  recentProjects: readonly Project[];
}): PaletteGroup[] {
  const text = query.trim();
  const command = (c: Command): PaletteItem => ({ kind: "command", key: `command:${c.id}`, command: c });
  const project = (p: Project): PaletteItem => ({ kind: "project", key: `project:${p._id}`, project: p });

  const listed = text ? matchCommands(commands, text) : commands;
  const byGroup = (group: CommandGroup) => listed.filter((c) => (c.group ?? "action") === group).map(command);

  if (!text) {
    return nonEmpty([
      { label: "Actions", items: byGroup("action") },
      { label: "Navigation", items: byGroup("navigation") },
      { label: "Recent projects", items: recentProjects.slice(0, RECENT_PROJECTS).map(project) },
    ]);
  }

  const groups = nonEmpty([
    { label: "Actions", items: byGroup("action") },
    { label: "Navigation", items: byGroup("navigation") },
    {
      label: "Nodes",
      items: (search?.nodes ?? []).map((node) => ({ kind: "node" as const, key: `node:${node._id}`, node })),
    },
    { label: "Projects", items: (search?.projects ?? []).map(project) },
  ]);
  // Only once the search has answered: otherwise it would flash up while results load.
  if (groups.length === 0 && search) {
    return [{ label: "Actions", items: [{ kind: "start-chat", key: "start-chat", text }] }];
  }
  return groups;
}

function nonEmpty(groups: PaletteGroup[]): PaletteGroup[] {
  return groups.filter((group) => group.items.length > 0);
}
