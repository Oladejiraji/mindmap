import { createClient, type AuthFunctions, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth } from "better-auth/minimal";
import { components, internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import authConfig from "./auth.config";

const authFunctions: AuthFunctions = internal.auth;

// Must match `identity.tokenIdentifier`: the JWT issuer (CONVEX_SITE_URL, see
// getAuthConfigProvider) and subject (the Better Auth user id).
const tokenIdentifierFor = (authUserId: string) =>
  `${process.env.CONVEX_SITE_URL}|${authUserId}`;

const findUser = (ctx: MutationCtx, authUserId: string) =>
  ctx.db
    .query("users")
    .withIndex("by_tokenIdentifier", (q) =>
      q.eq("tokenIdentifier", tokenIdentifierFor(authUserId)),
    )
    .unique();

export const authComponent = createClient<DataModel>(components.betterAuth, {
  authFunctions,
  triggers: {
    user: {
      onCreate: async (ctx, authUser) => {
        await ctx.db.insert("users", {
          tokenIdentifier: tokenIdentifierFor(authUser._id),
          name: authUser.name,
          email: authUser.email,
        });
      },
      onUpdate: async (ctx, newUser, oldUser) => {
        if (newUser.name === oldUser.name && newUser.email === oldUser.email) return;
        const user = await findUser(ctx, newUser._id);
        if (!user) return;
        await ctx.db.patch(user._id, { name: newUser.name, email: newUser.email });
      },
      onDelete: async (ctx, authUser) => {
        const user = await findUser(ctx, authUser._id);
        if (user) await ctx.db.delete(user._id);
        // Their sign-ins to other services (Google…) go with them.
        const connections = await ctx.db
          .query("connections")
          .withIndex("by_userId_and_service", (q) => q.eq("userId", authUser._id))
          .take(50);
        for (const connection of connections) await ctx.db.delete(connection._id);
      },
    },
  },
});

export const { onCreate, onUpdate, onDelete } = authComponent.triggersApi();

/**
 * Every address the app is served from: SITE_URL, then any others in
 * TRUSTED_ORIGINS (comma-separated, e.g. a custom domain as well as the
 * Vercel one).
 */
function siteUrls() {
  return [process.env.SITE_URL, ...(process.env.TRUSTED_ORIGINS ?? "").split(",")]
    .map((url) => url?.trim())
    .filter((url): url is string => !!url);
}

export const createAuth = (ctx: GenericCtx<DataModel>) =>
  betterAuth({
    database: authComponent.adapter(ctx),
    baseURL: process.env.SITE_URL,
    // Sign-ins are accepted from the site's hostname (any port, so a dev
    // server behind a proxy works) and from any listed in TRUSTED_ORIGINS.
    trustedOrigins: (request) => {
      const sites = siteUrls();
      const origin = request?.headers.get("origin") ?? "";
      try {
        const hostname = new URL(origin).hostname;
        if (sites.some((site) => new URL(site).hostname === hostname)) {
          return [origin];
        }
      } catch {}
      return sites;
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    // Sign in with Google: just who you are (openid, email, profile). Google
    // confirms the email, so it joins an existing account with that email.
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID as string,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        prompt: "select_account",
      },
    },
    plugins: [convex({ authConfig })],
  });
