import { api } from "@convex/api";
import type { Doc, Id } from "@convex/dataModel";
import type { OptimisticLocalStore } from "convex/browser";

/*
 * Optimistic updates: local changes applied the moment a mutation is sent,
 * so the UI doesn't wait for the server. Use with
 * `useMutation(api.x.y).withOptimisticUpdate(update)`.
 */

/** Shows a project's new name everywhere right away. */
export function renameProjectOptimistic(
  localStore: OptimisticLocalStore,
  args: { projectId: Id<"projects">; name: string },
) {
  const project = localStore.getQuery(api.projects.get, { projectId: args.projectId }) as Doc<"projects"> | null | undefined;
  if (project) {
    localStore.setQuery(api.projects.get, { projectId: args.projectId }, { ...project, name: args.name });
  }
  const projects = localStore.getQuery(api.projects.list, {}) as Doc<"projects">[] | undefined;
  if (projects) {
    localStore.setQuery(
      api.projects.list,
      {},
      projects.map((t) => (t._id === args.projectId ? { ...t, name: args.name } : t)),
    );
  }
  const tabs = localStore.getQuery(api.tabs.list, {});
  if (tabs) {
    localStore.setQuery(
      api.tabs.list,
      {},
      tabs.map((t) => (t.project._id === args.projectId ? { ...t, project: { ...t.project, name: args.name } } : t)),
    );
  }
}

/** Takes the tab out of the strip right away. */
export function closeTabOptimistic(localStore: OptimisticLocalStore, args: { projectId: Id<"projects"> }) {
  const open = localStore.getQuery(api.tabs.list, {});
  if (open) localStore.setQuery(api.tabs.list, {}, open.filter((t) => t.project._id !== args.projectId));
}

/** Same ordering as the server: listed tabs first, the rest after in their old order. */
export function reorderTabsOptimistic(localStore: OptimisticLocalStore, args: { projectIds: Id<"projects">[] }) {
  const open = localStore.getQuery(api.tabs.list, {});
  if (!open) return;
  const rank = new Map(args.projectIds.map((id, i) => [id as string, i]));
  const at = (t: (typeof open)[number], i: number) => rank.get(t.project._id) ?? args.projectIds.length + i;
  localStore.setQuery(
    api.tabs.list,
    {},
    open
      .map((t, i) => [at(t, i), t] as const)
      .sort(([a], [b]) => a - b)
      .map(([, t]) => t),
  );
}

/** Same as the server: the tab lands between the other pinned tabs and the rest. */
export function togglePinOptimistic(localStore: OptimisticLocalStore, args: { projectId: Id<"projects"> }) {
  const open = localStore.getQuery(api.tabs.list, {});
  const tab = open?.find((t) => t.project._id === args.projectId);
  if (!open || !tab) return;
  const others = open.filter((t) => t !== tab);
  localStore.setQuery(api.tabs.list, {}, [
    ...others.filter((t) => t.pinned),
    { ...tab, pinned: !tab.pinned },
    ...others.filter((t) => !t.pinned),
  ]);
}
