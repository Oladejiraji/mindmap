import type { FunctionReturnType } from "convex/server";
import type { api } from "@convex/api";
import type { Id } from "@convex/dataModel";
import { matchCommands } from "./match";
import type { Command, CommandGroup } from "./types";

/*
 * What the palette lists, in groups. With nothing typed: the commands for
 * where you are (actions, then navigation), then your recent projects;
 * the Chats, Documents and Files filters show your recent ones instead.
 * While typing: the commands that match, then the chats, documents (with
 * linked docs), groups, files (images, PDFs) and projects the search
 * found. When nothing matches at all, it offers to start a project with
 * what you typed. Each filter keeps one kind of thing; groups (the canvas
 * kind) show under All only.
 */

export type SearchResults = FunctionReturnType<typeof api.search.search>;
type SearchNode = SearchResults["nodes"][number];
type Project = { _id: Id<"projects">; name: string };

export type PaletteItem =
  | { kind: "command"; key: string; command: Command }
  | { kind: "node"; key: string; node: SearchNode }
  | { kind: "project"; key: string; project: Project }
  | { kind: "start-chat"; key: string; text: string };

export type PaletteGroup = { label: string; items: PaletteItem[] };

/** The palette's filter pills, in order. */
export const PALETTE_FILTERS = [
  { id: "all", label: "All" },
  { id: "chat", label: "Chats" },
  { id: "document", label: "Documents" },
  { id: "file", label: "Files" },
  { id: "project", label: "Projects" },
  { id: "command", label: "Commands" },
] as const;
export type PaletteFilter = (typeof PALETTE_FILTERS)[number]["id"];

/**
 * A group, with the filter that keeps it (none: All only), and whether
 * All shows it too.
 */
type Tagged = PaletteGroup & { filter: Exclude<PaletteFilter, "all"> | null; inAll?: boolean };

const RECENT_PROJECTS = 5;

export function paletteGroups({
  query,
  commands,
  search,
  recentProjects,
  recentNodes = [],
  filter = "all",
}: {
  query: string;
  commands: readonly Command[];
  /** The search's results for `query`; undefined while they load. */
  search: SearchResults | undefined;
  /** Newest first. */
  recentProjects: readonly Project[];
  /** Recent chats, documents or files, for those filters with nothing typed. */
  recentNodes?: readonly SearchNode[];
  filter?: PaletteFilter;
}): PaletteGroup[] {
  const text = query.trim();
  const command = (c: Command): PaletteItem => ({ kind: "command", key: `command:${c.id}`, command: c });
  const project = (p: Project): PaletteItem => ({ kind: "project", key: `project:${p._id}`, project: p });
  const node = (n: SearchNode): PaletteItem => ({ kind: "node", key: `node:${n._id}`, node: n });
  const ofType = (nodes: readonly SearchNode[], ...types: SearchNode["type"][]) =>
    nodes.filter((n) => types.includes(n.type)).map(node);

  const listed = text ? matchCommands(commands, text) : commands;
  const byGroup = (group: CommandGroup) => listed.filter((c) => (c.group ?? "action") === group).map(command);

  const keep = (groups: Tagged[]): PaletteGroup[] =>
    groups
      .filter((group) =>
        group.items.length > 0 && (filter === "all" ? group.inAll !== false : group.filter === filter),
      )
      .map(({ label, items }) => ({ label, items }));

  if (!text) {
    return keep([
      { label: "Actions", filter: "command", items: byGroup("action") },
      { label: "Navigation", filter: "command", items: byGroup("navigation") },
      { label: "Recent chats", filter: "chat", inAll: false, items: ofType(recentNodes, "chat") },
      { label: "Recent documents", filter: "document", inAll: false, items: ofType(recentNodes, "document", "linkedDoc") },
      { label: "Recent files", filter: "file", inAll: false, items: ofType(recentNodes, "image", "pdf") },
      { label: "Recent projects", filter: "project", items: recentProjects.slice(0, RECENT_PROJECTS).map(project) },
    ]);
  }

  const found = search?.nodes ?? [];
  const groups: Tagged[] = [
    { label: "Actions", filter: "command", items: byGroup("action") },
    { label: "Navigation", filter: "command", items: byGroup("navigation") },
    { label: "Chats", filter: "chat", items: ofType(found, "chat") },
    { label: "Documents", filter: "document", items: ofType(found, "document", "linkedDoc") },
    { label: "Groups", filter: null, items: ofType(found, "group") },
    { label: "Files", filter: "file", items: ofType(found, "image", "pdf") },
    { label: "Projects", filter: "project", items: (search?.projects ?? []).map(project) },
  ];
  // Only once the search has answered: otherwise it would flash up while
  // results load. Whether anything matched is asked before filtering.
  if (groups.every((group) => group.items.length === 0) && search) {
    return keep([{ label: "Actions", filter: "command", items: [{ kind: "start-chat", key: "start-chat", text }] }]);
  }
  return keep(groups);
}
