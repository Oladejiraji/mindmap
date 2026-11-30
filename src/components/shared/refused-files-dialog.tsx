"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Refused } from "@/lib/prepare-files";

/** The files that couldn't be added, each with why. Open while there are any. */
export function RefusedFilesDialog({ refused, onClose }: { refused: Refused[]; onClose: () => void }) {
  return (
    <AlertDialog open={refused.length > 0} onOpenChange={(open) => !open && onClose()}>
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
          <AlertDialogAction onClick={onClose}>OK</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
