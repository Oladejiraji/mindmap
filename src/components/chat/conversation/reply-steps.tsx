"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight } from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import type { Doc } from "@convex/dataModel";
import { CheckIcon } from "@/components/icons/check-icon";
import { RenderIf } from "@/components/shared/render-if";

/*
 * What a reply did, in one quiet line above it, so the reply itself is
 * what you read. While it's written, the line says what's happening now
 * (reading, writing, drafting changes), each change animating in. Once
 * it's done, the line is the last step, and opens to every step: the
 * same context the backend builds (convex/lib/context.ts), then whether
 * it suggested changes.
 */

type Step = { label: string; detail?: string };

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
  if (message.draftingSuggestion) return "Drafting changes…";
  if (message.content.length > 0) return "Writing…";
  const summary = readsSummary(reads.length, priorMessages);
  return summary ? `Reading ${summary}…` : "Thinking…";
}

/** Everything it did, in order, once it's done. */
function doneSteps(reads: string[], priorMessages: number, suggested: boolean): Step[] {
  const steps: Step[] = [];
  if (reads.length > 0) {
    const names = reads.slice(0, 2).join(" · ");
    const more = reads.length - 2;
    steps.push({ label: "Read connected nodes", detail: more > 0 ? `${names} +${more}` : names });
  }
  if (priorMessages > 0) {
    steps.push({ label: "Read the conversation", detail: readsSummary(0, priorMessages) });
  }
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

  const steps = doneSteps(reads, priorMessages, suggested);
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
              <CheckIcon aria-hidden className="size-3.5 shrink-0 text-fg-tertiary" />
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
