import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import schema from "./schema";
import { api } from "./_generated/api";
import { modules } from "./test.setup";

/*
 * Shared setup for the backend tests: a test deployment, and Alice (who
 * owns things) and Bob (who shouldn't see them). The extra dot in this
 * file's name keeps Convex from deploying it.
 */

export const NOT_FOUND = { data: { code: "NOT_FOUND" } };
export const UNAUTHORIZED = { data: { code: "UNAUTHORIZED" } };
export const code = (value: string) => ({ data: { code: value } });

export function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return { t, alice: t.withIdentity({ subject: "alice" }), bob: t.withIdentity({ subject: "bob" }) };
}

type User = ReturnType<typeof setup>["alice"];

/** A new project of the user's, with the chat it starts with, gone to (so its tab is open), as the app does. */
export async function newProject(user: User, name = "Project") {
  const created = await user.mutation(api.projects.create, { name });
  await user.mutation(api.tabs.open, { projectId: created.projectId });
  return created;
}

/** A node in the project, at a spot on the canvas. */
export async function newNode(
  user: User,
  projectId: Awaited<ReturnType<typeof newProject>>["projectId"],
  type: "chat" | "document",
  title: string,
  x = 0,
) {
  return await user.mutation(api.nodes.create, { projectId, type, title, position: { x, y: 0 } });
}
