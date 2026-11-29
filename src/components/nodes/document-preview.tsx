"use client";

import type { DocumentPreview as Preview } from "@/components/canvas/suggestion-previews";
import { EditedBlock } from "@/components/shared/edit-markdown";
import { togglePreview } from "@/lib/suggestion-review";

/**
 * Scrolls the document's own scroll area (not the page or canvas) so the
 * first change shows: it may be further down. Outside the component, so
 * it runs once, when the block mounts.
 */
function revealInBox(el: HTMLElement | null) {
  const box = el?.closest<HTMLElement>("[data-preview-scroll]");
  if (!el || !box) return;
  // Screen distances are scaled by the canvas's zoom; scrollTop isn't.
  const boxRect = box.getBoundingClientRect();
  const zoom = box.offsetHeight ? boxRect.height / box.offsetHeight : 1;
  const top = (el.getBoundingClientRect().top - boxRect.top) / zoom + box.scrollTop;
  box.scrollTop = Math.max(0, top - 8);
}

/**
 * A document with a suggested edit in it, in place of the document while
 * the suggestion is previewed: new text highlighted, removed text struck
 * through, small rewrites word by word. Read-only; the chat's card accepts
 * or rejects it.
 */
export function DocumentPreview({
  preview,
  wide = false,
  onBrand = false,
}: {
  preview: Preview;
  /** Full screen: a centred column. */
  wide?: boolean;
  /** On the blue card: highlights and text for blue. */
  onBrand?: boolean;
}) {
  const firstChange = preview.preview.findIndex((block) => block.kind !== "same");
  return (
    <div className="flex h-full flex-col">
      <div
        className={
          onBrand
            ? "flex shrink-0 items-center gap-2 px-3 py-1.5 text-caption-lg text-background/60"
            : "flex shrink-0 items-center gap-2 px-3 py-1.5 text-caption-lg text-fg-tertiary"
        }
      >
        <span>Suggested edit</span>
        <button
          type="button"
          onClick={() => togglePreview(preview.suggestionId)}
          className={
            onBrand
              ? "nodrag ml-auto cursor-pointer text-background/87 outline-none hover:text-background focus-visible:underline"
              : "nodrag ml-auto cursor-pointer text-fg-secondary outline-none hover:text-fg-primary focus-visible:underline"
          }
        >
          Hide preview
        </button>
      </div>
      <div data-preview-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div
          aria-label="Preview of the suggested edit"
          className={wide ? "node-markdown mx-auto flex w-full max-w-175 flex-col gap-1.5 px-6 py-6" : "node-markdown flex flex-col gap-1.5 px-3 pb-3"}
        >
          {preview.preview.map((block, i) => (
            <div key={i} ref={i === firstChange ? revealInBox : undefined} className="flex flex-col gap-1.5 *:my-0">
              <EditedBlock block={block} onBrand={onBrand} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
