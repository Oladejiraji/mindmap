import { v, type Infer } from "convex/values";

/*
 * The services a user can connect (sign in to from Mindmap), so it can
 * read their private pages there. Adding one means adding its OAuth
 * details here; connecting, storing and refreshing its tokens, and the
 * Connections settings are shared (convex/connections.ts).
 */

export const serviceValidator = v.union(v.literal("google"));
export type ServiceName = Infer<typeof serviceValidator>;

export type Service = {
  /** Its name, in settings and on "Connect …" buttons. */
  label: string;
  authUrl: string;
  tokenUrl: string;
  /** Where a token is revoked on disconnect, if the service has one. */
  revokeUrl?: string;
  /** What Mindmap asks for. As little as it needs. */
  scopes: string[];
  /** Extra sign-in parameters (offline access…). */
  authParams?: Record<string, string>;
  /** Env vars holding its OAuth client's id and secret. */
  clientIdEnv: string;
  clientSecretEnv: string;
  /** The account's name to show ("you@gmail.com"), from the token response. */
  accountOf: (tokens: TokenResponse) => string;
};

/** A service's token endpoint's answer (the standard OAuth fields). */
export type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
};

export const SERVICES: Record<ServiceName, Service> = {
  google: {
    label: "Google",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    revokeUrl: "https://oauth2.googleapis.com/revoke",
    // Reading Docs only, for now: editing will ask for `documents` when it comes.
    scopes: ["openid", "email", "https://www.googleapis.com/auth/documents.readonly"],
    // A refresh token (offline), asked for every time so a reconnect gets a new one.
    authParams: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
    clientIdEnv: "GOOGLE_DOCS_CLIENT_ID",
    clientSecretEnv: "GOOGLE_DOCS_CLIENT_SECRET",
    accountOf: (tokens) => emailInIdToken(tokens.id_token) ?? "Google account",
  },
};

/**
 * The email in an OpenID id token. Read without checking its signature:
 * it came straight from Google's token endpoint over TLS, which OpenID
 * Connect allows, and it's only shown, never trusted for access.
 */
function emailInIdToken(idToken: string | undefined): string | null {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { email?: unknown };
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}
