import {
  customAction,
  customCtx,
  customMutation,
  customQuery,
} from "convex-helpers/server/customFunctions";
import { action, mutation, query } from "../_generated/server";
import { requireUserId } from "./auth";
import { enforceLimit } from "./rateLimiter";

/**
 * Public query for signed-in users.
 *
 * Rejects with `UNAUTHORIZED` if the caller has no session.
 * Exposes `ctx.userId: string`.
 *
 * Access to a project's rows still has to be checked inline, through
 * lib/access (`requireProject`, `requireNode`, …): it depends on args.
 *
 * @example
 * export const list = userQuery({
 *   args: { projectId: v.id("projects") },
 *   handler: async (ctx, args) => {
 *     await requireProject(ctx, args.projectId);
 *     return await liveNodes(ctx, args.projectId);
 *   },
 * });
 */
export const userQuery = customQuery(
  query,
  customCtx(async (ctx) => {
    const userId = await requireUserId(ctx);
    return { userId };
  }),
);

/**
 * Public mutation for signed-in users. Rate-limited.
 *
 * Rejects with `UNAUTHORIZED` if the caller has no session, or `RateLimited`
 * if they've exhausted the `standardWrite` bucket (120/min, burst 30 per user).
 * Exposes `ctx.userId: string`.
 *
 * Access to a project's rows still has to be checked inline, through
 * lib/access.
 *
 * @example
 * export const rename = userMutation({
 *   args: { nodeId: v.id("nodes"), title: v.string() },
 *   handler: async (ctx, args) => {
 *     await requireNode(ctx, args.nodeId);
 *     await ctx.db.patch(args.nodeId, { title: normalizeTitle(args.title) });
 *   },
 * });
 */
export const userMutation = customMutation(
  mutation,
  customCtx(async (ctx) => {
    const userId = await requireUserId(ctx);
    await enforceLimit(ctx, "standardWrite", userId);
    return { userId };
  }),
);

/**
 * Public action for signed-in users, for work that reaches outside Convex
 * (fetching a linked doc). Rate-limited like userMutation.
 *
 * Exposes `ctx.userId: string`. Actions have no `ctx.db`: check access in
 * an internal query or mutation, passing it `ctx.userId`.
 */
export const userAction = customAction(
  action,
  customCtx(async (ctx) => {
    const userId = await requireUserId(ctx);
    await enforceLimit(ctx, "standardWrite", userId);
    return { userId };
  }),
);

/**
 * Public mutation that starts an AI reply on our Anthropic key. Rate-limited.
 *
 * Rejects with `UNAUTHORIZED` if the caller has no session, or `RateLimited`
 * if they've exhausted either the `llmRequest` bucket (20/min, burst 5) or
 * the `llmRequestDaily` ceiling (300/day). Exposes `ctx.userId: string`.
 *
 * The model call itself runs in a scheduled internal action. Because this
 * is a mutation, a refused request (no access, a reply already running)
 * rolls back and spends no tokens.
 */
export const llmMutation = customMutation(
  mutation,
  customCtx(async (ctx) => {
    const userId = await requireUserId(ctx);
    await enforceLimit(ctx, "llmRequest", userId);
    await enforceLimit(ctx, "llmRequestDaily", userId);
    return { userId };
  }),
);
