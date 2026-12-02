"use client";

import { Globe } from "lucide-react";
import type { Doc } from "@convex/dataModel";
import { Tip } from "@/components/ui/tooltip";

/** A page's site, for short labels: "stripe.com". */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** The web pages a finished reply read, as quiet links under it. Pages it couldn't read aren't shown. */
export function MessagePages({ message }: { message: Doc<"messages"> }) {
  const read = (message.pages ?? []).filter((page) => !page.failed);
  if (read.length === 0) return null;
  return (
    <ul aria-label="Pages read" className="mt-2 flex flex-wrap gap-1.5">
      {read.map((page) => (
        <li key={page.url}>
          <Tip label={page.title ?? page.url} side="top">
            <a
              href={page.url}
              target="_blank"
              rel="noreferrer"
              className="flex h-6 max-w-56 items-center gap-1.5 rounded-md bg-component px-2 text-caption-lg text-fg-secondary outline-none transition-colors hover:bg-component-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Globe aria-hidden className="size-3.5 shrink-0 text-fg-tertiary" />
              <span className="truncate">{hostOf(page.url)}</span>
            </a>
          </Tip>
        </li>
      ))}
    </ul>
  );
}
