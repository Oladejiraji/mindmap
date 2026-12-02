"use client";

import { useState } from "react";
import { useAction } from "convex/react";
import { api } from "@convex/api";
import { GoogleIcon } from "@/components/icons/google-icon";
import { SettingsPage, Section, Row } from "@/components/settings";
import { RenderIf } from "@/components/shared/render-if";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tip } from "@/components/ui/tooltip";
import { connectService } from "@/lib/connect";
import { handleError } from "@/lib/handle-error";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";

/**
 * The services you've signed in to from Mindmap, to read your private
 * pages there. One row each: connect, which account, disconnect.
 */
export function ConnectionsSettings({ outcome }: { outcome: "connected" | "failed" | "missingAccess" | null }) {
  const { data: connections } = useAuthedConvexQuery(api.connections.list, {});
  const start = useAction(api.connections.start);
  const disconnect = useAction(api.connections.disconnect);
  const [busy, setBusy] = useState(false);
  const google = connections?.find((c) => c.service === "google");

  const run = (work: () => Promise<unknown>, message: string) => {
    setBusy(true);
    work()
      .catch((err) => handleError(err, message))
      .finally(() => setBusy(false));
  };

  return (
    <SettingsPage
      title="Connections"
      description="Sign in to other services so Mindmap can read your private pages there."
    >
      <RenderIf condition={outcome === "connected"}>
        <p className="text-body-sm text-fg-secondary">Connected.</p>
      </RenderIf>
      <RenderIf condition={outcome === "failed"}>
        <p className="text-body-sm text-destructive">Couldn&rsquo;t connect. Try again.</p>
      </RenderIf>
      <RenderIf condition={outcome === "missingAccess"}>
        <p className="text-body-sm text-destructive">
          Mindmap needs access to your Google Docs. Connect again, and tick the box for Google Docs.
        </p>
      </RenderIf>
      <Section title="Services">
        <Row
          label="Google"
          hint={
            google?.broken
              ? "Google stopped accepting this connection. Connect again to keep reading private docs."
              : "Read private Google Docs you link on the canvas, and make the edits you accept in them."
          }
        >
          {connections === undefined ? (
            <Skeleton className="h-7 w-24 rounded-lg bg-component-hover" />
          ) : google && !google.broken ? (
            <Tip label={`Disconnect ${google.account}`} side="top">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => run(() => disconnect({ service: "google" }), "Couldn't disconnect Google")}
                >
                  Disconnect
                </Button>
            </Tip>
          ) : (
            <Button
              size="sm"
              variant="outline"
              isLoading={busy}
              onClick={() => run(() => connectService(start, "google"), "Couldn't start connecting Google")}
            >
              <GoogleIcon className="size-3.5" />
              {google?.broken ? "Reconnect" : "Connect"}
            </Button>
          )}
        </Row>
      </Section>
    </SettingsPage>
  );
}
