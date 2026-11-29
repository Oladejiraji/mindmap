import type { Id } from "@convex/dataModel";
import { routes } from "@/lib/routes";

/** Where a tab links: the project, with the node you last had in focus. */
export function tabHref(tab: { project: { _id: Id<"projects"> }; focus: Id<"nodes"> | null }) {
  return tab.focus ? routes.focus(tab.project._id, tab.focus) : routes.project(tab.project._id);
}
