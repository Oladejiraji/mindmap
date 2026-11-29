import { ConvexError } from "convex/values";
import type { Auth } from "convex/server";

type AuthCtx = { auth: Auth };

// Structured codes so the client can branch on intent without regex-matching
// error messages. Keep these stable — `src/lib/auth-errors.ts` matches on them.
const unauthorized = () =>
  new ConvexError({ code: "UNAUTHORIZED", message: "Unauthorized" });

/** The signed-in user's id. Access to rows goes through lib/access. */
export async function requireUserId(ctx: AuthCtx): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();

  if (!identity) throw unauthorized();
  return identity.subject;
}
