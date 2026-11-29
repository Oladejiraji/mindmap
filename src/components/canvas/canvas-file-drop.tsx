"use client";

import { useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import { MAX_DROPPED, sortDropped, titleFromFileName } from "@/lib/dropped-files";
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
export type DroppedDocument = { title: string; content: string };

/*
 * Dropping files on the canvas. Markdown files become documents where
 * they're dropped; any other file is listed in a dialog saying so. While
 * files are dragged over, the canvas shows where they'll go.
 */
export function useCanvasFileDrop({
  enabled,
  onDocuments,
}: {
  /** False under a node in focus: the drop is caught (so the browser doesn't open the file) and ignored. */
  enabled: boolean;
  /** Adds the documents, the first with its header at a point on screen. */
  onDocuments: (documents: DroppedDocument[], at: Point) => void;
}) {
  const [dragging, setDragging] = useState(false);
  // The files it couldn't take, for the dialog.
  const [refused, setRefused] = useState<string[]>([]);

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
    onDrop: async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      if (!enabled) return;
      const at = { x: e.clientX, y: e.clientY };
      const { markdown, other } = sortDropped([...e.dataTransfer.files]);
      if (other.length) setRefused(other.map((f) => f.name));
      if (!markdown.length) return;
      if (markdown.length > MAX_DROPPED) showError(`Added the first ${MAX_DROPPED}: that's the most one drop can add.`);
      const taken = markdown.slice(0, MAX_DROPPED);
      try {
        const texts = await Promise.all(taken.map((f) => f.text()));
        onDocuments(
          taken.map((f, i) => ({ title: titleFromFileName(f.name), content: texts[i] })),
          at,
        );
      } catch (err) {
        showError(err, "Couldn't read those files");
      }
    },
  };

  const overlay = (
    <RenderIf condition={dragging}>
      <div className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-[20px] border-2 border-dashed border-primary/40 bg-primary/4 motion-safe:animate-in motion-safe:fade-in-0">
        <p className="flex items-center gap-2 rounded-xl bg-surface-modal px-3 py-2 text-body-sm text-fg-secondary shadow-default">
          <FileUp className="size-4 text-fg-tertiary" />
          Drop markdown files to add them as documents
        </p>
      </div>
    </RenderIf>
  );

  const dialog = (
    <AlertDialog open={refused.length > 0} onOpenChange={(open) => !open && setRefused([])}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Only markdown files for now</AlertDialogTitle>
          <AlertDialogDescription>
            {refused.length === 1 ? "This file wasn't added:" : "These files weren't added:"}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto text-body-sm text-fg-primary">
          {refused.map((name, i) => (
            <li key={`${name}-${i}`} className="truncate">
              {name}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => setRefused([])}>OK</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { handlers, overlay, dialog };
}
