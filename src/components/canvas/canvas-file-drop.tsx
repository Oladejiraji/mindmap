"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import type { FileKind } from "@convex-lib/files";
import { parseLink } from "@convex-lib/integrations";
import { FILE_ACCEPT, mediaExtras, screenFiles, type MediaExtras, type Refused } from "@/lib/prepare-files";
import { MAX_DROPPED } from "@/lib/dropped-files";
import { showError } from "@/lib/toast";
import { RenderIf } from "@/components/shared/render-if";
import { RefusedFilesDialog } from "@/components/shared/refused-files-dialog";

type Point = { x: number; y: number };
export type DroppedDocument = { title: string; content: string };
export type DroppedMedia = { file: File; kind: FileKind; title: string } & MediaExtras;

/*
 * Files onto the canvas: dropped, pasted, or picked from the right-click
 * menu. Markdown files become documents; images and PDFs become file
 * nodes, all where they were dropped (pasted and picked: at the pointer).
 * Any other file, or one too big, is listed in a dialog saying why. While
 * files are dragged over, the canvas shows where they'll go. A pasted link
 * to a doc a provider can read (a Google Doc…) becomes a linked doc.
 */
export function useCanvasFileDrop({
  enabled,
  pointer,
  onFiles,
  onLink,
}: {
  /** False under a node in focus: a drop is caught (so the browser doesn't open the file) and ignored. */
  enabled: boolean;
  /** Where pasted and picked files go: the pointer, or the middle of the canvas. */
  pointer: () => Point | null;
  /** Adds them, the first with its header at a point on screen. */
  onFiles: (files: { documents: DroppedDocument[]; media: DroppedMedia[] }, at: Point) => void;
  /** Adds a linked doc from a pasted link, with its header at a point on screen. */
  onLink: (url: string, at: Point) => void;
}) {
  const [dragging, setDragging] = useState(false);
  // The files it couldn't take, and why, for the dialog.
  const [refused, setRefused] = useState<Refused[]>([]);
  const pickerRef = useRef<HTMLInputElement>(null);
  const pickAt = useRef<Point | null>(null);

  const take = async (list: File[], at: Point) => {
    const { accepted, refused: rejected, overflow } = await screenFiles(list);
    if (rejected.length) setRefused(rejected);
    if (overflow) showError(`Added the first ${MAX_DROPPED}: that's the most one drop can add.`);
    if (accepted.length === 0) return;
    try {
      const documents: DroppedDocument[] = [];
      const media: DroppedMedia[] = [];
      await Promise.all(
        accepted.map(async ({ file, kind, title }, i) => {
          if (kind === "document") documents[i] = { title, content: await file.text() };
          else media[i] = { file, kind, title, ...(await mediaExtras(file, kind)) };
        }),
      );
      // In the order dropped (markdown first, from screenFiles); the arrays have gaps where the other kind was.
      onFiles({ documents: documents.filter(Boolean), media: media.filter(Boolean) }, at);
    } catch (err) {
      showError(err, "Couldn't read those files");
    }
  };
  // The latest `take`, for the paste listener added once.
  const takeRef = useRef(take);
  const onLinkRef = useRef(onLink);
  useEffect(() => {
    takeRef.current = take;
    onLinkRef.current = onLink;
  });

  // Pasting an image, a file or a doc's link onto the canvas (not into a field) adds it at the pointer.
  useEffect(() => {
    if (!enabled) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      const text = e.clipboardData?.getData("text/plain") ?? "";
      const link = files.length === 0 && parseLink(text) ? text.trim() : null;
      if (files.length === 0 && !link) return;
      e.preventDefault();
      const at = pointer();
      if (!at) return;
      if (link) onLinkRef.current(link, at);
      else void takeRef.current(files, at);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [enabled, pointer]);

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");

  const handlers = {
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = enabled ? "copy" : "none";
      if (enabled && !dragging) setDragging(true);
    },
    onDragLeave: (e: DragEvent) => {
      // Only when leaving the canvas, not moving between its children.
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      if (enabled) void take([...e.dataTransfer.files], { x: e.clientX, y: e.clientY });
    },
  };

  /** Opens the file picker; what's picked lands at `at`. */
  const pick = (at: Point) => {
    pickAt.current = at;
    pickerRef.current?.click();
  };

  const elements = (
    <>
      <input
        ref={pickerRef}
        type="file"
        multiple
        accept={FILE_ACCEPT}
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // Cleared, so picking the same file again still fires.
          e.target.value = "";
          const at = pickAt.current ?? pointer();
          if (files.length && at) void take(files, at);
        }}
      />
      <RenderIf condition={dragging}>
        <div className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-[20px] border-2 border-dashed border-primary/40 bg-primary/4 motion-safe:animate-in motion-safe:fade-in-0">
          <p className="flex items-center gap-2 rounded-xl bg-surface-modal px-3 py-2 text-body-sm text-fg-secondary shadow-default">
            <FileUp className="size-4 text-fg-tertiary" />
            Drop markdown, images or PDFs to add them
          </p>
        </div>
      </RenderIf>
      <RefusedFilesDialog refused={refused} onClose={() => setRefused([])} />
    </>
  );

  return { handlers, pick, elements };
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
