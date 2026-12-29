"use client";

import { useRef, useState, type ComponentProps } from "react";
import type { ExtraProps } from "react-markdown";
import { Check, Copy } from "lucide-react";
import { handleError } from "@/lib/handle-error";
import { cn } from "@/lib/utils";
import { Tip } from "@/components/ui/tooltip";
import { iconIn, iconOut, iconSwap } from "./conversation/message-actions";

/**
 * A code block in a message, with Copy at its top right on hover. Copy
 * confirms with a check for a moment, like the message's own.
 */
// react-markdown's `node` is taken out so it doesn't reach the DOM.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function CodeBlock({ node, className, children, ...props }: ComponentProps<"pre"> & ExtraProps) {
  const pre = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard
      .writeText(pre.current?.textContent ?? "")
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch((err) => handleError(err, "Couldn't copy"));
  };
  return (
    <div className="group/code relative my-3">
      {/* Room on the right so the button never covers the code. */}
      <pre ref={pre} className={cn("my-0! pr-10!", className)} {...props}>
        {children}
      </pre>
      <Tip label={copied ? "Copied" : "Copy"}>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Copied" : "Copy code"}
          className="absolute top-1.5 right-1.5 flex size-6 cursor-pointer items-center justify-center rounded-md text-fg-tertiary opacity-0 outline-none transition-[opacity,color,background-color] group-hover/code:opacity-100 hover:bg-transparent-hover hover:text-fg-primary focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-3.5"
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
