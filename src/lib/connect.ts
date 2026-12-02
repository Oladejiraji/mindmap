import type { FunctionArgs } from "convex/server";
import type { api } from "@convex/api";

type StartArgs = FunctionArgs<typeof api.connections.start>;

/**
 * Sends the browser to `service`'s sign-in, to come back to this page
 * afterwards. `start` is `useAction(api.connections.start)`.
 */
export async function connectService(
  start: (args: StartArgs) => Promise<{ url: string }>,
  service: StartArgs["service"],
): Promise<void> {
  const { url } = await start({ service, returnTo: window.location.pathname + window.location.search });
  window.location.assign(url);
}
