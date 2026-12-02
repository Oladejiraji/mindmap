"use client";

import { useState, type ReactNode } from "react";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowRight, Sparkles } from "lucide-react";
import { api } from "@convex/api";
import { SERVICES } from "@convex-lib/connections/services";
import { useCanvasActions } from "@/components/canvas/canvas-actions";
import { NODE_META } from "@/components/nodes/meta";
import { RenderIf } from "@/components/shared/render-if";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { connectService } from "@/lib/connect";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { handleError } from "@/lib/handle-error";
import {
  acceptLabel,
  isPreviewed,
  skippedChanges,
  togglePreview,
  toggleSkipped,
  useSuggestionReview,
} from "@/lib/suggestion-review";
import { cn } from "@/lib/utils";

/*
 * What the AI suggested, under the reply that made it: why, then each
 * change (a new node, a connection, edits to a document), each of which
 * can be skipped. A new node's connection to this chat is part of its row. Accept and Reject answer it; Preview shows it on the
 * canvas (new nodes as ghosts, edits in their documents). Once answered,
 * it's one line, so the chat stays a conversation.
 */

export type Suggestion = FunctionReturnType<typeof api.suggestions.listByNode>[number];
type Change = NonNullable<Suggestion["changes"]>[number];

const OUTCOME: Record<Exclude<Suggestion["state"], "pending">, string> = {
  accepted: "Accepted",
  rejected: "Rejected",
  superseded: "Replaced by a newer suggestion",
  out_of_date: "Out of date: a document changed",
};

// Like a card on the canvas: white, with the node's shadow, holding a grey area.
const card = "mt-3 flex flex-col gap-2.5 rounded-[20px] bg-white p-2 shadow-node";
const chip =
  "rounded-full bg-white px-2 text-caption-lg leading-5 text-fg-secondary inset-ring-[0.5px] inset-ring-border-default";

export function SuggestionCard({ suggestion }: { suggestion: Suggestion }) {
  const actions = useCanvasActions();
  const reject = useMutation(api.suggestions.reject);
  const startConnecting = useAction(api.connections.start);
  const { data: connections } = useAuthedConvexQuery(api.connections.list, {});
  const [busy, setBusy] = useState<"accept" | "reject" | "allow" | null>(null);
  const review = useSuggestionReview();

  const answer = (kind: "accept" | "reject" | "allow", run: () => Promise<unknown>, message: string) => () => {
    setBusy(kind);
    run()
      .catch((err) => handleError(err, message))
      .finally(() => setBusy(null));
  };
  const dismiss = answer("reject", () => reject({ suggestionId: suggestion._id }), "Couldn't dismiss it");

  // Answered: one line, and how applying its edits to a linked doc went.
  if (suggestion.state !== "pending") {
    const applied = suggestion.applied;
    return (
      <div className="mt-3 flex flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1.5 text-caption-lg text-fg-tertiary">
        <Sparkles aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{suggestion.reason}</span>
        <span aria-hidden>·</span>
        <span className="shrink-0">
          {OUTCOME[suggestion.state]}
          {suggestion.kept && ` ${suggestion.kept.count} of ${suggestion.kept.of}`}
        </span>
        <RenderIf condition={applied?.state === "applying"}>
          <span aria-hidden>·</span>
          <span className="shrink-0 gradient-text-shimmer">Applying to the doc…</span>
        </RenderIf>
        <RenderIf condition={applied?.state === "done"}>
          <span aria-hidden>·</span>
          <span className="shrink-0">Applied to the doc</span>
        </RenderIf>
        <RenderIf condition={suggestion.state === "out_of_date"}>
          <button
            type="button"
            disabled={!!busy}
            onClick={dismiss}
            className="ml-auto shrink-0 cursor-pointer text-fg-secondary hover:text-fg-primary"
          >
            Dismiss
          </button>
        </RenderIf>
      </div>
      <RenderIf condition={applied?.state === "failed"}>
        <p className="pl-5 text-caption-lg text-destructive">Couldn&rsquo;t apply to the doc: {applied?.problem}</p>
      </RenderIf>
      </div>
    );
  }

  const changes = suggestion.changes ?? [];
  const skipped = skippedChanges(review, suggestion._id);
  const previewing = isPreviewed(review, suggestion._id);
  // Kept edits to a linked doc are made with its service: until it's connected, that's the button.
  const needsEditing = changes.find(
    (change) =>
      change.kind === "edit" &&
      change.service &&
      !skipped.has(change.index) &&
      !connections?.find((c) => c.service === change.service && !c.broken),
  );
  const editService = needsEditing?.kind === "edit" ? needsEditing.service : undefined;

  return (
    <section aria-label="Suggested changes" className={card}>
      <Heading>
        <span className="shrink-0 text-caption-lg text-fg-tertiary">· suggested changes</span>
      </Heading>

      <div className="flex flex-col gap-2 rounded-xl bg-background-2 px-3 py-2.5">
        <p className="text-caption-lg text-fg-secondary">{suggestion.reason}</p>
        <ul aria-label="Changes" className="flex flex-col gap-1">
          {changes.map((change) => (
            <ChangeRow
              key={change.index}
              change={change}
              skipped={skipped.has(change.index)}
              // With only one change, skipping it is just Reject.
              onToggle={changes.length > 1 ? () => toggleSkipped(suggestion._id, change.index) : undefined}
            />
          ))}
        </ul>
      </div>

      <div className="flex gap-1.5 px-0.5 pb-0.5">
        {editService ? (
          <Button
            size="xs"
            isLoading={busy === "allow"}
            disabled={!!busy || connections === undefined}
            onClick={answer(
              "allow",
              () => connectService(startConnecting, editService),
              "Couldn't start connecting",
            )}
          >
            Connect {SERVICES[editService].label}
          </Button>
        ) : (
          <Button
            size="xs"
            isLoading={busy === "accept"}
            disabled={!!busy || skipped.size >= changes.length || connections === undefined}
            onClick={answer(
              "accept",
              () => actions.acceptSuggestion(suggestion._id, [...skipped]),
              "Couldn't apply the suggestion",
            )}
          >
            {acceptLabel(skipped.size, changes.length)}
          </Button>
        )}
        <Button size="xs" variant="ghost" disabled={!!busy} onClick={dismiss}>
          Reject
        </Button>
        {/* Shown on the canvas by default; this turns that off and on. */}
        <Button
          size="xs"
          variant="outline"
          aria-pressed={previewing}
          onClick={() => togglePreview(suggestion._id)}
          className={cn("ml-auto", previewing && "bg-muted text-fg-primary")}
        >
          {previewing ? "Hide preview" : "Preview"}
        </Button>
      </div>
    </section>
  );
}

function Heading({ children }: { children?: ReactNode }) {
  return (
    <div className="flex h-5 min-w-0 items-center gap-1.5 px-0.5">
      <Sparkles aria-hidden className="size-3.5 shrink-0 text-fg-tertiary" />
      <span className="shrink-0 text-body-sm font-medium text-fg-primary">Canvas</span>
      {children}
    </div>
  );
}

/** "1 rewritten", "2 added", "1 removed": an edit's changes, counted. */
function countEdits(changes: Extract<Change, { kind: "edit" }>["changes"]) {
  const rewritten = changes.filter((c) => c.before !== null && c.after !== null).length;
  const added = changes.filter((c) => c.before === null && c.after !== null).length;
  const removed = changes.filter((c) => c.before !== null && c.after === null).length;
  return [rewritten > 0 && `${rewritten} rewritten`, added > 0 && `${added} added`, removed > 0 && `${removed} removed`].filter(
    (label): label is string => !!label,
  );
}

function ChangeRow({ change, skipped, onToggle }: { change: Change; skipped: boolean; onToggle?: () => void }) {
  const { icon, title, detail, label } = describe(change);
  return (
    <li className="group/change flex items-start gap-2 rounded-lg bg-white px-2 py-1.5">
      <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center text-fg-tertiary [&_svg]:size-3.5", skipped && "opacity-40")}>
        {icon}
      </span>
      <div className={cn("min-w-0 flex-1 transition-opacity", skipped && "opacity-40")}>
        <p className="truncate text-caption-lg font-medium text-fg-primary">{title}</p>
        <RenderIf condition={!!detail}>
          <div className="mt-0.5 flex flex-wrap gap-1 text-caption-lg text-fg-tertiary">{detail}</div>
        </RenderIf>
      </div>
      <RenderIf condition={!!onToggle}>
        <button
          type="button"
          aria-pressed={skipped}
          aria-label={skipped ? `Put back: ${label}` : `Skip: ${label}`}
          onClick={onToggle}
          className={cn(
            "shrink-0 cursor-pointer text-caption-lg leading-5 text-fg-secondary outline-none hover:text-fg-primary focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50",
            // Skipped: always shown, so it's clear how to put it back.
            !skipped && "opacity-0 group-hover/change:opacity-100",
          )}
        >
          {skipped ? "Undo" : "Skip"}
        </button>
      </RenderIf>
    </li>
  );
}

function describe(change: Change): { icon: ReactNode; title: string; detail?: ReactNode; label: string } {
  switch (change.kind) {
    case "create": {
      const Icon = NODE_META[change.type].icon;
      const kind = `New ${NODE_META[change.type].label.toLowerCase()}`;
      const link = change.linked === "readsIt" ? "this chat reads it" : change.linked === "readsChat" ? "reads this chat" : null;
      const detail = link ? `${kind} · ${link}` : kind;
      return { icon: <Icon />, title: change.title, detail, label: `${detail}: ${change.title}` };
    }
    case "connect":
      return {
        icon: <ArrowRight />,
        title: `${change.from} → ${change.to}`,
        detail: `${change.to} reads ${change.from}`,
        label: `Connect ${change.from} to ${change.to}`,
      };
    case "edit": {
      const Icon = NODE_META.document.icon;
      return {
        icon: <Icon />,
        title: change.title,
        detail: countEdits(change.changes).map((count) => (
          <span key={count} className={chip}>
            {count}
          </span>
        )),
        label: `Edits to ${change.title}`,
      };
    }
  }
}

/** What's arrived of a suggestion the model is still writing. */
export type DraftSuggestion = { reason?: string; edits: number; nodes: string[] };

/**
 * Stands in for a suggestion while the model is still writing it (a few
 * seconds after the reply text ends), filling in as it arrives: the
 * reason, how many edits so far, the new nodes' titles. Same shape as the
 * card, so the real one replaces it without a jump.
 */
export function SuggestionPlaceholder({ draft }: { draft?: DraftSuggestion }) {
  const edits = draft?.edits ?? 0;
  const nodes = draft?.nodes ?? [];
  return (
    <section aria-label="Drafting a suggestion" role="status" className={card}>
      <Heading>
        <span className="gradient-text-shimmer shrink-0 text-caption-lg">· drafting changes…</span>
      </Heading>
      <div className="flex flex-col gap-2 rounded-xl bg-background-2 px-3 py-2.5">
        <RenderIf condition={!!draft?.reason}>
          <p className="text-caption-lg text-fg-secondary">{draft?.reason}</p>
        </RenderIf>
        <RenderIf condition={!draft?.reason}>
          <Skeleton aria-hidden className="my-0.5 h-3 w-3/4 rounded bg-component-hover" />
        </RenderIf>
        <RenderIf condition={edits > 0}>
          <span className={cn("w-fit", chip)}>
            {edits} {edits === 1 ? "edit" : "edits"}
          </span>
        </RenderIf>
        <RenderIf condition={nodes.length > 0}>
          <ul aria-label="New nodes" className="flex flex-col gap-1">
            {nodes.map((title, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 motion-safe:animate-in motion-safe:fade-in-0">
                <span className="min-w-0 truncate text-caption-lg font-medium text-fg-primary">{title}</span>
              </li>
            ))}
          </ul>
        </RenderIf>
        <RenderIf condition={!draft}>
          <Skeleton aria-hidden className="h-5 w-24 rounded-full bg-component-hover" />
        </RenderIf>
      </div>
      <div aria-hidden className="h-7" />
    </section>
  );
}
