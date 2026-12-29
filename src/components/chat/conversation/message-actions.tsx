"use client";

import { useState } from "react";
import { Check, Copy, GitBranch } from "lucide-react";
import { handleError } from "@/lib/handle-error";
import { cn } from "@/lib/utils";
import { RenderIf } from "@/components/shared/render-if";
import { Tip } from "@/components/ui/tooltip";

// Icon swap (interfaces.dev): the incoming icon grows from 0.25 and
// unblurs as the outgoing one does the reverse
export const iconSwap =
  "absolute transition-[opacity,scale,filter] duration-200 ease-out motion-reduce:transition-opacity";
export const iconIn = "scale-100 opacity-100 blur-0";
export const iconOut = "scale-[0.25] opacity-0 blur-[4px]";

const action =
  "flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-caption-lg text-fg-tertiary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-3.5";

/*
 * Under a message: Copy, and under a reply, Branch from here (where the
 * chat offers it). Under your own messages they sit on the right and show
 * on hover, so your side of the chat stays quiet. Copy confirms with a
 * check for a moment.
 */
export function MessageActions({
  content,
  onBranch,
  mine = false,
}: {
  content: string;
  onBranch?: () => void;
  /** Under your own message: on the right, shown on hover. */
  mine?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard
      .writeText(content)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch((err) => handleError(err, "Couldn't copy"));
  };
  return (
    <div
      className={cn(
        "flex items-center gap-1",
        mine
          ? "mt-1 justify-end opacity-0 transition-opacity group-hover/msg:opacity-100 focus-within:opacity-100"
          : "mt-1.5 -ml-1.5",
      )}
    >
      <RenderIf condition={!!onBranch}>
        <button type="button" onClick={onBranch} className={action}>
          <GitBranch />
          Branch from here
        </button>
        <span aria-hidden className="mx-1 h-4 w-px bg-border-default" />
      </RenderIf>
      <Tip label={copied ? "Copied" : "Copy"}>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Copied" : "Copy"}
          className={cn(action, "w-6 justify-center px-0")}
        >
          <span className="relative flex size-3.5 items-center justify-center">
            <Check className={cn(iconSwap, copied ? iconIn : iconOut)} />
            <Copy className={cn(iconSwap, copied ? iconOut : iconIn)} />
          </span>
        </button>
      </Tip>
    </div>
  );
}
