import type { Id } from "@convex/dataModel";

// Single source of truth for app paths. If a URL moves, change it here
// once — all Link hrefs, router.push calls, redirect guards, and route-
// group checks read from this registry.
export const routes = {
  home: "/",
  getStarted: "/get-started",
  settings: "/settings",
  settingsAccount: "/settings/account",
  settingsPreferences: "/settings/preferences",
  settingsGeneral: "/settings/general", // old address, redirects to Workspace
  settingsWorkspace: "/settings/workspace",
  settingsTeams: "/settings/teams",
  settingsHotkeys: "/settings/hotkeys",
  settingsConnections: "/settings/connections",
  onboarding: "/onboarding",
  newProject: "/new",
  signIn: "/sign-in",
  signUp: "/sign-up",
  signOut: "/sign-out",
  project: (projectId: Id<"projects">) => `/p/${projectId}`,
  // A node in focus takes over the project's page; the canvas is under it.
  focus: (projectId: Id<"projects">, nodeId: Id<"nodes">) => `/p/${projectId}?focus=${nodeId}`,
  // The canvas with the node selected and in view (search results land here).
  reveal: (projectId: Id<"projects">, nodeId: Id<"nodes">) => `/p/${projectId}?node=${nodeId}`,
} as const;

/** The project a path is in, if it's a project page. */
export function projectIdFromPath(pathname: string): Id<"projects"> | undefined {
  return /^\/p\/([^/?]+)/.exec(pathname)?.[1] as Id<"projects"> | undefined;
}

// Paths where a client-side auth-error redirect should be a no-op
// (they're the auth flow itself, redirecting into them would loop or
// clobber a transition that's about to resolve).
export const PUBLIC_ROUTES: readonly string[] = [
  routes.signIn,
  routes.signUp,
  routes.signOut,
];
