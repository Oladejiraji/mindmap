import { v } from "convex/values";
import { internalMutation, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { decrypt, encrypt, pkceChallenge, randomToken } from "./lib/connections/crypto";
import { grantsAccess, SERVICES, serviceValidator, type ServiceName, type TokenResponse } from "./lib/connections/services";
import { userAction, userQuery } from "./lib/functions";

/*
 * Connections: a user signs in to another service (Google…) from Mindmap,
 * so it can read their private pages there. The flow is OAuth with PKCE:
 *   1. `start` saves a one-time state for this user and returns the
 *      service's sign-in URL.
 *   2. The service sends the browser back to /api/connect/<service>/callback
 *      (a Next route), which calls `finish` as the same signed-in user.
 *   3. `finish` checks the state is theirs and fresh, trades the code for
 *      tokens, and saves them encrypted.
 * Actions get a working access token through `accessTokenFor`, which
 * refreshes it when it's run out. Tokens never reach the browser. Once
 * connected, the user's linked docs that were waiting on it are read.
 */

/** How long a started sign-in stays usable. */
const START_TTL_MS = 10 * 60_000;
/** An access token this close to expiring is refreshed first. */
const EXPIRY_MARGIN_MS = 60_000;
const TIMEOUT_MS = 10_000;

/** Where the service sends the browser back to. Must match its OAuth client's redirect URI. */
const redirectUri = (service: ServiceName) => `${process.env.SITE_URL}/api/connect/${service}/callback`;

/** The user's connections, for settings: which account, and whether it needs connecting again. */
export const list = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("connections")
      .withIndex("by_userId_and_service", (q) => q.eq("userId", ctx.userId))
      .take(Object.keys(SERVICES).length);
    return rows.map((row) => ({ service: row.service, account: row.account, broken: row.broken ?? false }));
  },
});

/**
 * Starts connecting `service`: returns the URL to send the browser to.
 * `returnTo` is the app path to come back to (settings, or the canvas).
 */
export const start = userAction({
  args: { service: serviceValidator, returnTo: v.string() },
  handler: async (ctx, args): Promise<{ url: string }> => {
    const service = SERVICES[args.service];
    const state = randomToken();
    const verifier = randomToken();
    await ctx.runMutation(internal.connections.saveStart, {
      state,
      userId: ctx.userId,
      service: args.service,
      verifier,
      returnTo: safePath(args.returnTo),
    });
    const params = new URLSearchParams({
      client_id: env(service.clientIdEnv),
      redirect_uri: redirectUri(args.service),
      response_type: "code",
      scope: service.scopes.join(" "),
      state,
      code_challenge: await pkceChallenge(verifier),
      code_challenge_method: "S256",
      ...service.authParams,
    });
    return { url: `${service.authUrl}?${params}` };
  },
});

/**
 * Finishes connecting, from the callback: checks the state was started by
 * this user and is fresh, trades the code for tokens, and saves them.
 * Returns whether it connected, the path to go back to (null if the
 * state wasn't theirs or had expired), and `missingAccess` if they signed
 * in without granting what Mindmap needs (an unticked checkbox): then
 * nothing is saved.
 */
export const finish = userAction({
  args: { service: serviceValidator, state: v.string(), code: v.string() },
  handler: async (ctx, args): Promise<{ connected: boolean; returnTo: string | null; missingAccess?: boolean }> => {
    const started = await ctx.runMutation(internal.connections.takeStart, {
      state: args.state,
      userId: ctx.userId,
      service: args.service,
    });
    if (!started) return { connected: false, returnTo: null };
    const service = SERVICES[args.service];
    const tokens = await tokenRequest(service.tokenUrl, {
      grant_type: "authorization_code",
      code: args.code,
      redirect_uri: redirectUri(args.service),
      code_verifier: started.verifier,
      client_id: env(service.clientIdEnv),
      client_secret: env(service.clientSecretEnv),
    });
    if (!tokens?.access_token) return { connected: false, returnTo: started.returnTo };
    const scopes = tokens.scope?.split(" ") ?? [];
    if (!grantsAccess(service, scopes)) return { connected: false, returnTo: started.returnTo, missingAccess: true };
    await ctx.runMutation(internal.connections.save, {
      userId: ctx.userId,
      service: args.service,
      account: service.accountOf(tokens),
      scopes,
      accessToken: await encrypt(tokens.access_token),
      refreshToken: tokens.refresh_token ? await encrypt(tokens.refresh_token) : undefined,
      expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    });
    await ctx.scheduler.runAfter(0, internal.linkedDocs.refreshWaiting, { userId: ctx.userId });
    return { connected: true, returnTo: started.returnTo };
  },
});

/**
 * Drops a sign-in the user backed out of at the service (or that failed
 * there), from the callback: returns where it should have gone back to.
 */
export const cancel = userAction({
  args: { service: serviceValidator, state: v.string() },
  handler: async (ctx, args): Promise<{ returnTo: string | null }> => {
    const started = await ctx.runMutation(internal.connections.takeStart, {
      state: args.state,
      userId: ctx.userId,
      service: args.service,
    });
    return { returnTo: started?.returnTo ?? null };
  },
});

/** Disconnects `service`: revokes the token with the service, then forgets it. */
export const disconnect = userAction({
  args: { service: serviceValidator },
  handler: async (ctx, args): Promise<null> => {
    const row = await ctx.runQuery(internal.connections.find, { userId: ctx.userId, service: args.service });
    if (!row) return null;
    const service = SERVICES[args.service];
    // Best effort: forgetting it matters more than the service hearing about it.
    if (service.revokeUrl) {
      try {
        const token = await decrypt(row.refreshToken ?? row.accessToken);
        await fetch(service.revokeUrl, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        console.warn(`[connections] revoking ${args.service} failed:`, err instanceof Error ? err.message : "unknown");
      }
    }
    await ctx.runMutation(internal.connections.remove, { connectionId: row._id });
    return null;
  },
});

/**
 * A working access token for `userId` on `service`, refreshed if it ran
 * out; null if they haven't connected it, or it needs connecting again.
 * For actions only: never return it to the browser.
 */
export async function accessTokenFor(ctx: ActionCtx, userId: string, service: ServiceName): Promise<string | null> {
  const row: Doc<"connections"> | null = await ctx.runQuery(internal.connections.find, { userId, service });
  if (!row || row.broken) return null;
  if (row.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return await decrypt(row.accessToken);
  if (!row.refreshToken) {
    await ctx.runMutation(internal.connections.markBroken, { connectionId: row._id });
    return null;
  }
  const def = SERVICES[service];
  const tokens = await tokenRequest(def.tokenUrl, {
    grant_type: "refresh_token",
    refresh_token: await decrypt(row.refreshToken),
    client_id: env(def.clientIdEnv),
    client_secret: env(def.clientSecretEnv),
  });
  if (!tokens?.access_token) {
    // Refused (revoked, or expired: every 7 days while Google's app is in testing). Unreachable: try next time.
    if (tokens?.error) await ctx.runMutation(internal.connections.markBroken, { connectionId: row._id });
    return null;
  }
  await ctx.runMutation(internal.connections.refreshed, {
    connectionId: row._id,
    accessToken: await encrypt(tokens.access_token),
    // Some services send a new refresh token each time.
    refreshToken: tokens.refresh_token ? await encrypt(tokens.refresh_token) : undefined,
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
  });
  return tokens.access_token;
}

/** Posts to a token endpoint. Null if it couldn't be reached; the answer (maybe an error) otherwise. */
async function tokenRequest(url: string, form: Record<string, string>): Promise<TokenResponse | null> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await response.json()) as TokenResponse;
    return response.ok ? body : { error: body.error ?? `HTTP ${response.status}` };
  } catch {
    return null;
  }
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} isn't set`);
  return value;
}

/** An app path to go back to: only ever a path on this site, never somewhere else. */
function safePath(path: string): string {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\") ? path : "/settings/connections";
}

// ---------------------------------------------------------------------------
// Internal: the actions' reads and writes

export const saveStart = internalMutation({
  args: {
    state: v.string(),
    userId: v.string(),
    service: serviceValidator,
    verifier: v.string(),
    returnTo: v.string(),
  },
  handler: async (ctx, args) => {
    const startId = await ctx.db.insert("connectionStarts", { ...args, expiresAt: Date.now() + START_TTL_MS });
    // Cleared once it can't be used, if it never was.
    await ctx.scheduler.runAfter(START_TTL_MS, internal.connections.dropStart, { startId });
    return null;
  },
});

/** Uses up a started sign-in: its verifier and return path, if it's this user's, for this service, and fresh. */
export const takeStart = internalMutation({
  args: { state: v.string(), userId: v.string(), service: serviceValidator },
  handler: async (ctx, args) => {
    const started = await ctx.db
      .query("connectionStarts")
      .withIndex("by_state", (q) => q.eq("state", args.state))
      .unique();
    if (!started) return null;
    await ctx.db.delete(started._id);
    if (started.userId !== args.userId || started.service !== args.service || started.expiresAt < Date.now()) return null;
    return { verifier: started.verifier, returnTo: started.returnTo };
  },
});

export const dropStart = internalMutation({
  args: { startId: v.id("connectionStarts") },
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.startId)) await ctx.db.delete(args.startId);
    return null;
  },
});

export const find = internalQuery({
  args: { userId: v.string(), service: serviceValidator },
  handler: async (ctx, args) =>
    await ctx.db
      .query("connections")
      .withIndex("by_userId_and_service", (q) => q.eq("userId", args.userId).eq("service", args.service))
      .unique(),
});

/** Saves a new connection, replacing one the user had for the service. */
export const save = internalMutation({
  args: {
    userId: v.string(),
    service: serviceValidator,
    account: v.string(),
    scopes: v.array(v.string()),
    accessToken: v.string(),
    refreshToken: v.optional(v.string()),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("connections")
      .withIndex("by_userId_and_service", (q) => q.eq("userId", args.userId).eq("service", args.service))
      .unique();
    if (existing) {
      // Keep the old refresh token if the service didn't send a new one.
      await ctx.db.replace(existing._id, { ...args, refreshToken: args.refreshToken ?? existing.refreshToken });
    } else {
      await ctx.db.insert("connections", args);
    }
    return null;
  },
});

export const refreshed = internalMutation({
  args: {
    connectionId: v.id("connections"),
    accessToken: v.string(),
    refreshToken: v.optional(v.string()),
    expiresAt: v.number(),
  },
  handler: async (ctx, { connectionId, refreshToken, ...fields }) => {
    if (!(await ctx.db.get(connectionId))) return null;
    await ctx.db.patch(connectionId, { ...fields, ...(refreshToken && { refreshToken }) });
    return null;
  },
});

export const markBroken = internalMutation({
  args: { connectionId: v.id("connections") },
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.connectionId)) await ctx.db.patch(args.connectionId, { broken: true });
    return null;
  },
});

export const remove = internalMutation({
  args: { connectionId: v.id("connections") },
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.connectionId)) await ctx.db.delete(args.connectionId);
    return null;
  },
});
