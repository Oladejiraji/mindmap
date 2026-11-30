"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import { bytesMatch, IMAGE_TYPES, PDF_TYPE, type FileKind } from "@convex-lib/files";
import { imageCardSize, MAX_DROPPED, sortDropped, titleFromFileName } from "@/lib/dropped-files";
import { renderPdfPreview } from "@/lib/pdf-preview";
import { showError } from "@/lib/toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { RenderIf } from "@/components/shared/render-if";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
export type DroppedDocument = { title: string; content: string };
export type DroppedMedia = {
  file: File;
  kind: FileKind;
  title: string;
  size?: Size;
  /** A PDF's first page, as an image, and its page count. */
  preview?: Blob;
  pageCount?: number;
};

/** A PDF card's width; it's as tall as its first page needs, within limits. */
const PDF_CARD_WIDTH = 280;

/** What the file picker accepts. */
const ACCEPT = [".md", ".markdown", "text/markdown", ...IMAGE_TYPES, PDF_TYPE].join(",");

/*
 * Files onto the canvas: dropped, pasted, or picked from the right-click
 * menu. Markdown files become documents; images and PDFs become file
 * nodes, all where they were dropped (pasted and picked: at the pointer).
 * Any other file, or one too big, is listed in a dialog saying why. While
 * files are dragged over, the canvas shows where they'll go.
 */
export function useCanvasFileDrop({
  enabled,
  pointer,
  onFiles,
}: {
  /** False under a node in focus: a drop is caught (so the browser doesn't open the file) and ignored. */
  enabled: boolean;
  /** Where pasted and picked files go: the pointer, or the middle of the canvas. */
  pointer: () => Point | null;
  /** Adds them, the first with its header at a point on screen. */
  onFiles: (files: { documents: DroppedDocument[]; media: DroppedMedia[] }, at: Point) => void;
}) {
  const [dragging, setDragging] = useState(false);
  // The files it couldn't take, and why, for the dialog.
  const [refused, setRefused] = useState<{ name: string; reason: string }[]>([]);
  const pickerRef = useRef<HTMLInputElement>(null);
  const pickAt = useRef<Point | null>(null);

  const take = async (list: File[], at: Point) => {
    const sorted = sortDropped(list);
    const { markdown } = sorted;
    // A file whose first bytes aren't what its type says (a renamed HEIC, say) is refused here:
    // the server trusts the type the browser gives.
    const genuine = await Promise.all(sorted.media.map(({ file }) => startsRight(file)));
    const media = sorted.media.filter((_, i) => genuine[i]);
    const rejected = [
      ...sorted.refused,
      ...sorted.media.filter((_, i) => !genuine[i]).map(({ file }) => ({ name: file.name, reason: "Its contents don't match its file type" })),
    ];
    if (rejected.length) setRefused(rejected);
    const count = markdown.length + media.length;
    if (count === 0) return;
    if (count > MAX_DROPPED) showError(`Added the first ${MAX_DROPPED}: that's the most one drop can add.`);
    const keptMarkdown = markdown.slice(0, MAX_DROPPED);
    const keptMedia = media.slice(0, Math.max(0, MAX_DROPPED - keptMarkdown.length));
    try {
      const [texts, extras] = await Promise.all([
        Promise.all(keptMarkdown.map((f) => f.text())),
        Promise.all(keptMedia.map(({ file, kind }) => (kind === "image" ? imageExtras(file) : pdfExtras(file)))),
      ]);
      onFiles(
        {
          documents: keptMarkdown.map((f, i) => ({ title: titleFromFileName(f.name), content: texts[i] })),
          media: keptMedia.map(({ file, kind }, i) => ({
            file,
            kind,
            title: titleFromFileName(file.name) || (kind === "image" ? "Pasted image" : "Untitled"),
            ...extras[i],
          })),
        },
        at,
      );
    } catch (err) {
      showError(err, "Couldn't read those files");
    }
  };
  // The latest `take`, for the paste listener added once.
  const takeRef = useRef(take);
  useEffect(() => {
    takeRef.current = take;
  });

  // Pasting an image or file onto the canvas (not into a field) adds it at the pointer.
  useEffect(() => {
    if (!enabled) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length === 0) return;
      e.preventDefault();
      const at = pointer();
      if (at) void takeRef.current(files, at);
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
        accept={ACCEPT}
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
      <AlertDialog open={refused.length > 0} onOpenChange={(open) => !open && setRefused([])}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{refused.length === 1 ? "A file wasn't added" : "Some files weren't added"}</AlertDialogTitle>
            <AlertDialogDescription>Markdown files, images (PNG, JPEG, GIF, WebP) and PDFs can be added.</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto">
            {refused.map(({ name, reason }, i) => (
              <li key={`${name}-${i}`} className="flex flex-col">
                <span className="truncate text-body-sm text-fg-primary">{name}</span>
                <span className="text-caption-lg text-fg-tertiary">{reason}</span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setRefused([])}>OK</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return { handlers, pick, elements };
}

/** An image's card size, from its pixels; nothing if it can't be read (the type's default is used). */
async function imageExtras(file: File): Promise<Pick<DroppedMedia, "size">> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = imageCardSize({ width: bitmap.width, height: bitmap.height });
    bitmap.close();
    return { size };
  } catch {
    return {};
  }
}

/** A PDF's first page and page count, and a card sized to the page; nothing if it can't be read (an icon card). */
async function pdfExtras(file: File): Promise<Pick<DroppedMedia, "size" | "preview" | "pageCount">> {
  const preview = await renderPdfPreview(file);
  if (!preview) return {};
  return {
    preview: preview.image,
    pageCount: preview.pageCount,
    size: imageCardSize({ width: preview.width, height: preview.height }, PDF_CARD_WIDTH),
  };
}

/** Whether the file's first bytes are what its type says. */
async function startsRight(file: File): Promise<boolean> {
  return bytesMatch(file.type, new Uint8Array(await file.slice(0, 16).arrayBuffer()));
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
