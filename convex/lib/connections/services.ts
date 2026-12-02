import { v, type Infer } from "convex/values";

/*
 * The services a user can connect (sign in to from Mindmap), so it can
 * read their private pages there. Adding one means adding its OAuth
 * details here; connecting, storing and refreshing its tokens, and the
 * Connections settings are shared (convex/connections.ts).
 */

export const serviceValidator = v.union(v.literal("google"));
export type ServiceName = Infer<typeof serviceValidator>;

/**
 * Why a page can't be read until its owner does something with a service:
 * connect it (not connected, or the connection stopped working), or use
 * an account that can open it (`noAccess`).
 */
export const accessNeedValidator = v.object({
  service: serviceValidator,
  reason: v.union(v.literal("connect"), v.literal("noAccess")),
});
export type AccessNeed = Infer<typeof accessNeedValidator>;

/**
 * Whether the user granted what Mindmap needs there. A consent screen can
 * let them untick it (Google's checkboxes): signing in succeeds anyway,
 * with no access.
 */
export function grantsAccess(service: Service, granted: string[]): boolean {
  return service.required.every((scope) => granted.includes(scope));
}

export type Service = {
  /** Its name, in settings and on "Connect …" buttons. */
  label: string;
  authUrl: string;
  tokenUrl: string;
  /** Where a token is revoked on disconnect, if the service has one. */
  revokeUrl?: string;
  /** What Mindmap asks for. */
  scopes: string[];
  /** Of those, what has to be granted for the connection to be any use. */
  required: string[];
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
    // Google Docs, read and write: one connection reads private docs and makes the edits you accept.
    scopes: ["openid", "email", "https://www.googleapis.com/auth/documents"],
    required: ["https://www.googleapis.com/auth/documents"],
    // Google's account picker every time, so the account is chosen, not whichever the browser is on;
    // consent every time, so a reconnect gets a new refresh token (offline). Not `include_granted_scopes`:
    // it would add permissions granted before, and with more than one beyond sign-in Google shows them as
    // checkboxes that can be left unticked. With Docs alone it's a plain Allow.
    authParams: { access_type: "offline", prompt: "select_account consent" },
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
