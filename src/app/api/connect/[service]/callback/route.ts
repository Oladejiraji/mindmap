import type { NextRequest } from "next/server";
import { api } from "@convex/api";
import { SERVICES, type ServiceName } from "@convex-lib/connections/services";
import { fetchAuthAction } from "@/lib/auth-server";
import { POPUP_DONE } from "@/lib/connect";
import { routes } from "@/lib/routes";

/**
 * Where a service (Google…) sends the browser back after you sign in to
 * connect it. Finishes connecting as the signed-in user (Convex checks the
 * state was theirs), then goes back to the page that started it. Any
 * failure lands on Connections settings, saying so.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/connect/[service]/callback">) {
  const { service: name } = await ctx.params;
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  // A popup's sign-in fails on its done page; one in the tab, on Connections settings.
  const failed = (returnTo?: string | null) =>
    redirectTo(returnTo === POPUP_DONE ? `${POPUP_DONE}?error=1` : `${routes.settingsConnections}?error=1`);

  if (!Object.hasOwn(SERVICES, name)) return failed();
  const service = name as ServiceName;
  if (params.get("error") || !code || !state) {
    // Backed out at Google (or it failed there): drop the sign-in, and say so where it was headed.
    if (!state) return failed();
    const { returnTo } = await fetchAuthAction(api.connections.cancel, { service, state }).catch(() => ({ returnTo: null }));
    return failed(returnTo);
  }
  try {
    const { connected, returnTo, missingAccess } = await fetchAuthAction(api.connections.finish, { service, state, code });
    if (missingAccess) {
      return redirectTo(returnTo === POPUP_DONE ? `${POPUP_DONE}?error=access` : `${routes.settingsConnections}?error=access`);
    }
    if (!connected || !returnTo) return failed(returnTo);
    const back = new URL(returnTo, request.nextUrl.origin);
    if (back.pathname === routes.settingsConnections) back.searchParams.set("connected", service);
    return redirectTo(back.pathname + back.search);
  } catch (err) {
    console.error("[connect] finishing failed:", err instanceof Error ? err.message : "unknown");
    return failed();
  }
}

/**
 * A redirect to a path on this site. Relative, so the browser keeps the
 * address it's on: behind the dev proxy, Next sees its own localhost port.
 */
function redirectTo(path: string) {
  return new Response(null, { status: 307, headers: { location: path } });
}
