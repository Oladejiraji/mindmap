"use client";

import { useState, type ReactNode } from "react";
import { useAction } from "convex/react";
import { X } from "lucide-react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { SERVICES, type AccessNeed } from "@convex-lib/connections/services";
import { PROVIDERS, type ProviderName } from "@convex-lib/integrations";
import { CheckIcon } from "@/components/icons/check-icon";
import { PROVIDER_ICONS } from "@/components/integrations/provider-icons";
import { RenderIf } from "@/components/shared/render-if";
import { Button } from "@/components/ui/button";
import { connectService } from "@/lib/connect";
import { handleError } from "@/lib/handle-error";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";

/*
 * What a linked doc its owner can't read yet needs, and the one action
 * that fixes it, where the doc is: on its card, under its icon, and a card
 * above the composer it was pasted into and under the message it went with. Live: once connected, the
 * docs waiting are read (connections.finish) and the card moves on.
 */

type Waiting = { title: string; provider: ProviderName; externalId: string; needs: AccessNeed };

/** "Resume", "Resume and Cover letter", "3 docs". */
function docsLabel(docs: Waiting[]): string {
  if (docs.length === 1) return docs[0].title;
  if (docs.length === 2) return `${docs[0].title} and ${docs[1].title}`;
  return `${docs.length} docs`;
}

type Standing = "connect" | "reconnect" | "noAccess" | "reading";

/** Where things stand for a waiting doc, given the user's connection to its service (undefined while loading). */
function standingOf(connection: { broken: boolean } | undefined, needs: AccessNeed): Standing {
  if (connection?.broken) return "reconnect";
  if (connection && needs.reason === "noAccess") return "noAccess";
  // Connected and it still needs connecting: it's being read now.
  if (connection) return "reading";
  return "connect";
}

/**
 * The card, above the composer or under a message: away from the doc, so
 * it says which doc, which service, and why. `onDismiss` shows a close
 * button.
 */
export function ConnectCard({ docs, onDismiss }: { docs: Waiting[]; onDismiss?: () => void }) {
  const { data: connections } = useAuthedConvexQuery(api.connections.list, {});
  const start = useAction(api.connections.start);
  const [opening, setOpening] = useState(false);
  const first = docs[0];
  if (!first) return null;
  const service = SERVICES[first.needs.service];
  const provider = PROVIDERS[first.provider];
  const Icon = PROVIDER_ICONS[first.provider];
  const connection = connections?.find((c) => c.service === first.needs.service);
  const label = docsLabel(docs);

  const connect = () => {
    setOpening(true);
    connectService(start, first.needs.service)
      .catch((err) => handleError(err, `Couldn't start connecting ${service.label}`))
      .finally(() => setOpening(false));
  };

  const standing = standingOf(connection, first.needs);
  const message: ReactNode = {
    reconnect: `${service.label} stopped accepting your connection. Reconnect to read ${label}.`,
    noAccess: (
      <>
        {connection?.account} can&rsquo;t open {label}.{" "}
        <a
          href={provider.openUrl(first.externalId)}
          target="_blank"
          rel="noreferrer"
          className="text-fg-secondary underline-offset-2 hover:underline"
        >
          Ask for access
        </a>
      </>
    ),
    reading: `Connected as ${connection?.account}. Reading ${label}…`,
    connect: `${label} ${docs.length === 1 ? "is" : "are"} private. Connect ${service.label} to read ${docs.length === 1 ? "it" : "them"}.`,
  }[standing];
  const action = { reconnect: "Reconnect", noAccess: "Switch account", reading: null, connect: "Connect" }[standing];

  const row = (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 gap-3">
        <Icon className="mt-0.5 size-5 shrink-0" />
        <div className="min-w-0">
          <p className="text-body-sm font-medium text-fg-primary">{provider.label}</p>
          <p className="text-caption-lg text-fg-tertiary">{message}</p>
        </div>
      </div>
      <RenderIf condition={!!action && connections !== undefined}>
        <Button size="sm" variant="outline" isLoading={opening} onClick={connect}>
          {action}
        </Button>
      </RenderIf>
    </div>
  );

  return (
    <section
      aria-label={`Connect ${service.label}`}
      className="corner-squircle overflow-hidden rounded-3xl bg-surface-container shadow-border motion-safe:animate-fade-up"
    >
      <div className="flex h-10 items-center justify-between border-b border-border-default/[0.28] pr-2 pl-4">
        <p className="text-body-sm text-fg-secondary">Connect to read {docs.length === 1 ? "this doc" : "these docs"}</p>
        <RenderIf condition={!!onDismiss}>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={onDismiss}
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-fg-tertiary outline-none hover:bg-component-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <X className="size-4" />
          </button>
        </RenderIf>
      </div>
      {row}
    </section>
  );
}

/**
 * The short version, on a linked doc's card, under its icon: its header
 * already says what it is, so just where things stand and the fix
 * ("Private", Connect).
 */
export function ConnectStatus({ needs }: { needs: AccessNeed }) {
  const { data: connections } = useAuthedConvexQuery(api.connections.list, {});
  const start = useAction(api.connections.start);
  const [opening, setOpening] = useState(false);
  const service = SERVICES[needs.service];
  const connection = connections?.find((c) => c.service === needs.service);
  const standing = standingOf(connection, needs);
  const status = { reconnect: "Connection expired", noAccess: "No access", reading: "Reading…", connect: "Private" }[standing];
  const action = { reconnect: "Reconnect", noAccess: "Switch account", reading: null, connect: "Connect" }[standing];
  const detail = {
    reconnect: `${service.label} stopped accepting your connection. Reconnect to keep reading it.`,
    noAccess: `${connection?.account} can't open it. Ask its owner to share it, or switch account.`,
    reading: null,
    connect: `Connect ${service.label} to read it.`,
  }[standing];

  const connect = () => {
    setOpening(true);
    connectService(start, needs.service)
      .catch((err) => handleError(err, `Couldn't start connecting ${service.label}`))
      .finally(() => setOpening(false));
  };

  return (
    <span className="flex max-w-full flex-col items-center gap-2 px-4 text-center">
      <span className="flex max-w-full flex-col items-center gap-0.5">
        <span className="text-body-sm font-medium text-fg-primary">{status}</span>
        <RenderIf condition={!!detail}>
          <span className="line-clamp-3 text-caption-lg text-fg-tertiary">{detail}</span>
        </RenderIf>
      </span>
      <RenderIf condition={!!action && connections !== undefined}>
        <Button size="xs" variant="outline" isLoading={opening} onClick={connect} className="nodrag shrink-0">
          {action}
        </Button>
      </RenderIf>
    </span>
  );
}

/**
 * The card for the attached docs among `nodeIds` that are waiting: above
 * the composer (dismissible), or under a sent message. Under a message,
 * once they're read it says so, since they weren't in the reply.
 */
export function WaitingDocs({
  nodeIds,
  dismissible = false,
  afterSend = false,
}: {
  nodeIds: Id<"nodes">[];
  dismissible?: boolean;
  /** Under a sent message: says when they're readable, to ask again. */
  afterSend?: boolean;
}) {
  const { data: waiting } = useAuthedConvexQuery(api.linkedDocs.waiting, nodeIds.length > 0 ? { nodeIds } : "skip");
  const [dismissed, setDismissed] = useState<string | null>(null);
  // How many docs it's seen waiting, so it can say when they've been read.
  const [seen, setSeen] = useState(0);
  const key = (waiting ?? []).map((doc) => doc.nodeId).join(",");
  if (afterSend && waiting && waiting.length > seen) setSeen(waiting.length);

  if (waiting && waiting.length > 0 && dismissed !== key) {
    return (
      <div className={afterSend ? "mt-2" : "mb-2"}>
        <ConnectCard docs={waiting} onDismiss={dismissible ? () => setDismissed(key) : undefined} />
      </div>
    );
  }
  if (afterSend && waiting?.length === 0 && seen > 0) {
    return (
      <p className="mt-1.5 flex items-center justify-end gap-1.5 text-caption-lg text-fg-tertiary">
        <CheckIcon className="size-3.5" />
        {seen === 1 ? "It's readable now. Ask again to include it." : "They're readable now. Ask again to include them."}
      </p>
    );
  }
  return null;
}
