import { NextResponse, type NextRequest } from "next/server";
import { api } from "@convex/api";
import { fetchAuthAction } from "@/lib/auth-server";
import { routes } from "@/lib/routes";

/**
 * Where a service (Google…) sends the browser back after you sign in to
 * connect it. Finishes connecting as the signed-in user (Convex checks the
 * state was theirs), then goes back to the page that started it. Any
 * failure lands on Connections settings, saying so.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/connect/[service]/callback">) {
  const { service } = await ctx.params;
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const failed = () => redirectTo(request, `${routes.settingsConnections}?error=1`);

  if (params.get("error") || !code || !state || service !== "google") return failed();
  try {
    const { returnTo } = await fetchAuthAction(api.connections.finish, { service, state, code });
    const back = new URL(returnTo, request.nextUrl.origin);
    if (back.pathname === routes.settingsConnections) back.searchParams.set("connected", service);
    return redirectTo(request, back.pathname + back.search);
  } catch (err) {
    console.error("[connect] finishing failed:", err instanceof Error ? err.message : "unknown");
    return failed();
  }
}

/** A redirect to a path on this site, as the browser sees it (behind the dev proxy too). */
function redirectTo(request: NextRequest, path: string) {
  const url = request.nextUrl.clone();
  const target = new URL(path, url.origin);
  url.pathname = target.pathname;
  url.search = target.search;
  return NextResponse.redirect(url);
}
