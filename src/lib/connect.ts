import type { FunctionArgs } from "convex/server";
import type { api } from "@convex/api";

type StartArgs = FunctionArgs<typeof api.connections.start>;

/** Where a sign-in in a popup ends: a page that closes itself. */
export const POPUP_DONE = "/api/connect/done";

/**
 * Connects `service` in a popup, so the page (and anything typed in it)
 * stays put; what's waiting on it updates live once it's connected. If
 * the browser blocks the popup, goes to the sign-in in this tab and comes
 * back here after. Call it straight from a click: the popup has to open
 * before anything is awaited. `start` is `useAction(api.connections.start)`.
 */
export async function connectService(
  start: (args: StartArgs) => Promise<{ url: string }>,
  service: StartArgs["service"],
): Promise<void> {
  const popup = window.open("", "mindmap-connect", "popup,width=520,height=680");
  if (!popup) {
    const { url } = await start({ service, returnTo: window.location.pathname + window.location.search });
    window.location.assign(url);
    return;
  }
  try {
    const { url } = await start({ service, returnTo: POPUP_DONE });
    popup.location.href = url;
  } catch (err) {
    popup.close();
    throw err;
  }
}
