"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight, X } from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import type { Doc } from "@convex/dataModel";
import { CheckIcon } from "@/components/icons/check-icon";
import { RenderIf } from "@/components/shared/render-if";
import { hostOf } from "./message-pages";

/*
 * What a reply did, in one quiet line above it, so the reply itself is
 * what you read. While it's written, the line says what's happening now
 * (reading, searching the web, reading a web page, writing, drafting
 * changes), each change animating in. Once it's done, the line is the
 * last step, and opens to every step: the same context the backend builds
 * (convex/lib/context.ts), its web searches and the pages it read, then
 * whether it suggested changes.
 */

/** `failed`: something it tried and couldn't do, marked so. */
type Step = { label: string; detail?: string; failed?: boolean };

/** "2 nodes and 5 messages": what it reads, in a few words. */
function readsSummary(nodes: number, messages: number): string {
  const parts = [
    nodes > 0 && `${nodes} ${nodes === 1 ? "node" : "nodes"}`,
    messages > 0 && `${messages} ${messages === 1 ? "message" : "messages"}`,
  ].filter((part): part is string => !!part);
  return parts.join(" and ");
}

/** What it's doing right now, while it's written. */
function liveLabel(message: Doc<"messages">, reads: string[], priorMessages: number): string {
  // The web step it's on stays until the next one or the text going on, so this only moves forward.
  if (message.activity?.kind === "search") return `Searching “${message.activity.target}”…`;
  if (message.activity?.kind === "read") return `Reading ${hostOf(message.activity.target)}…`;
  if (message.draftingSuggestion) return "Drafting changes…";
  if (message.content.length > 0) return "Writing…";
  const summary = readsSummary(reads.length, priorMessages);
  return summary ? `Reading ${summary}…` : "Thinking…";
}

/** "stripe.com · notion.so +1": a few sites, in a few words. */
function sitesSummary(pages: Doc<"messages">["pages"] & {}): string {
  const sites = [...new Set(pages.map((page) => hostOf(page.url)))];
  const more = sites.length - 2;
  return more > 0 ? `${sites.slice(0, 2).join(" · ")} +${more}` : sites.join(" · ");
}

/** “frontend roles” · “react jobs” +1: a few searches, in a few words. */
function queriesSummary(searches: Doc<"messages">["searches"] & {}): string {
  const queries = [...new Set(searches.map((search) => `“${search.query}”`))];
  const more = queries.length - 2;
  return more > 0 ? `${queries.slice(0, 2).join(" · ")} +${more}` : queries.join(" · ");
}

/** Everything it did, in order, once it's done. */
function doneSteps(message: Doc<"messages">, reads: string[], priorMessages: number, suggested: boolean): Step[] {
  const steps: Step[] = [];
  if (reads.length > 0) {
    const names = reads.slice(0, 2).join(" · ");
    const more = reads.length - 2;
    steps.push({ label: "Read connected nodes", detail: more > 0 ? `${names} +${more}` : names });
  }
  if (priorMessages > 0) {
    steps.push({ label: "Read the conversation", detail: readsSummary(0, priorMessages) });
  }
  const searches = message.searches ?? [];
  const found = searches.filter((search) => !search.failed);
  const notFound = searches.filter((search) => search.failed);
  // A failure before what worked, so a reply that got there doesn't end on one.
  if (notFound.length > 0) steps.push({ label: "Couldn't search", detail: queriesSummary(notFound), failed: true });
  if (found.length > 0) steps.push({ label: "Searched the web", detail: queriesSummary(found) });
  const pages = message.pages ?? [];
  const read = pages.filter((page) => !page.failed);
  const unread = pages.filter((page) => page.failed);
  if (unread.length > 0) steps.push({ label: "Couldn't read", detail: sitesSummary(unread), failed: true });
  if (read.length > 0) {
    steps.push({ label: read.length === 1 ? "Read a web page" : "Read web pages", detail: sitesSummary(read) });
  }
  const needs = message.needsEditAccess ?? [];
  const tried = needs.filter((doc) => doc.attempted);
  const asked = needs.filter((doc) => !doc.attempted);
  if (tried.length > 0) {
    steps.push({ label: "Couldn't suggest edits", detail: tried.map((doc) => doc.title).join(" · "), failed: true });
  }
  if (asked.length > 0) steps.push({ label: "Needs edit access", detail: asked.map((doc) => doc.title).join(" · ") });
  if (suggested) steps.push({ label: "Suggested changes" });
  return steps;
}

export function ReplySteps({
  message,
  reads,
  priorMessages,
  suggested,
}: {
  message: Doc<"messages">;
  /** Titles of the nodes it reads. */
  reads: string[];
  /** How many messages came before it. */
  priorMessages: number;
  /** Whether it suggested changes. */
  suggested: boolean;
}) {
  if (message.isStreaming) {
    const label = liveLabel(message, reads, priorMessages);
    return (
      <div role="status" className="mb-2 flex h-5 min-w-0 items-center gap-1.5 text-caption-lg">
        <ThinkingOrb state="working" size={20} theme="light" aria-hidden />
        {/* Keyed by what it says, so each new step animates in. */}
        <span key={label} className="gradient-text-shimmer truncate motion-safe:animate-blur-in">
          {label}
        </span>
      </div>
    );
  }

  const steps = doneSteps(message, reads, priorMessages, suggested);
  const last = steps.at(-1);
  if (!last) return null;

  return (
    <Collapsible.Root className="mb-2">
      <Collapsible.Trigger className="group/steps flex h-5 max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-md text-caption-lg text-fg-tertiary outline-none transition-colors hover:text-fg-secondary focus-visible:ring-2 focus-visible:ring-ring/50">
        <span className="truncate">{last.label}</span>
        <RenderIf condition={steps.length > 1}>
          <ChevronRight
            aria-hidden
            className="size-3.5 shrink-0 transition-transform duration-200 group-data-panel-open/steps:rotate-90 motion-reduce:transition-none"
          />
        </RenderIf>
      </Collapsible.Trigger>
      <Collapsible.Panel className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <ul aria-label="What this reply did" className="flex flex-col gap-1 pt-1.5">
          {steps.map((step) => (
            <li key={step.label} className="flex min-w-0 items-center gap-2 text-caption-lg">
              {step.failed ? (
                <X aria-hidden className="size-3.5 shrink-0 text-destructive" />
              ) : (
                <CheckIcon aria-hidden className="size-3.5 shrink-0 text-fg-tertiary" />
              )}
              <span className="shrink-0 text-fg-secondary">{step.label}</span>
              <RenderIf condition={!!step.detail}>
                <span className="truncate text-fg-tertiary">{step.detail}</span>
              </RenderIf>
            </li>
          ))}
        </ul>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
