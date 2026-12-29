"use client";

import { useState } from "react";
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

/**
 * The web pages a finished reply used, as quiet links under it: the ones
 * it read, then its sources from its searches, once each.
 * Pages it couldn't read aren't shown.
 */
export function MessagePages({ message }: { message: Doc<"messages"> }) {
  const read = (message.pages ?? []).filter((page) => !page.failed);
  const cited = (message.sources ?? []).filter((source) => !read.some((page) => page.url === source.url));
  const pages = [...read, ...cited];
  if (pages.length === 0) return null;
  return (
    <ul aria-label="Web pages" className="mt-2 flex flex-wrap gap-1.5">
      {pages.map((page) => (
        <li key={page.url}>
          <Tip label={page.title ?? page.url} side="top">
            <a
              href={page.url}
              target="_blank"
              rel="noreferrer"
              className="flex h-6 max-w-56 items-center gap-1.5 rounded-md bg-component px-2 text-caption-lg text-fg-secondary outline-none transition-colors hover:bg-component-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <SiteIcon host={hostOf(page.url)} />
              <span className="truncate">{hostOf(page.url)}</span>
            </a>
          </Tip>
        </li>
      ))}
    </ul>
  );
}

/** A site's favicon, from Google's favicon service; the globe if it won't load. */
function SiteIcon({ host }: { host: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <Globe aria-hidden className="size-3.5 shrink-0 text-fg-tertiary" />;
  return (
    // A tiny remote icon: next/image would only add a proxy hop.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`}
      alt=""
      aria-hidden
      width={14}
      height={14}
      loading="lazy"
      onError={() => setBroken(true)}
      className="size-3.5 shrink-0 rounded-xs"
    />
  );
}
