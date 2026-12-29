import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { MAX_SEARCHES } from "./lib/models";
import { rateLimiter } from "./lib/rateLimiter";

/*
 * How many web searches a user's replies can make: up to MAX_SEARCHES a
 * reply, within a daily allowance (webSearchDaily). Anthropic runs the
 * searches mid-reply, so a reply is given what's left before it starts,
 * and what it used is counted when it ends.
 */

/** How many searches the user's next reply can make: 0 once today's are used up. */
export const allowance = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args): Promise<number> => {
    const { value } = await rateLimiter.getValue(ctx, "webSearchDaily", {
      key: args.userId,
    });
    return Math.max(0, Math.min(MAX_SEARCHES, Math.floor(value)));
  },
});

/** Counts the searches a reply made against the user's day. */
export const spend = internalMutation({
  args: { userId: v.string(), count: v.number() },
  handler: async (ctx, args) => {
    if (args.count <= 0) return null;
    const { ok } = await rateLimiter.limit(ctx, "webSearchDaily", {
      key: args.userId,
      count: args.count,
    });
    if (ok) return null;
    // Replies running side by side used more than was left: what's left is used up.
    const { value } = await rateLimiter.getValue(ctx, "webSearchDaily", {
      key: args.userId,
    });
    const left = Math.floor(value);
    if (left > 0)
      await rateLimiter.limit(ctx, "webSearchDaily", {
        key: args.userId,
        count: left,
      });
    return null;
  },
});
