"use client";

import { useRef } from "react";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { showError } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Under an empty document: "or import a Markdown file", which fills it with the file's text. */
export function DocumentImport({ nodeId, onBrand = false }: { nodeId: Id<"nodes">; onBrand?: boolean }) {
  const save = useMutation(api.documents.save);
  const pickerRef = useRef<HTMLInputElement>(null);

  const importFile = async (file: File) => {
    try {
      await save({ nodeId, content: await file.text() });
    } catch (err) {
      showError(err, `Couldn't import ${file.name}`);
    }
  };

  return (
    <div className={cn("px-2 pb-2 text-caption-lg", onBrand ? "text-background/60" : "text-fg-tertiary")}>
      <p>
        or import a{" "}
        <button
          type="button"
          onClick={() => pickerRef.current?.click()}
          className={cn(
            "cursor-pointer underline-offset-2 outline-none hover:underline focus-visible:underline",
            onBrand ? "text-background/87" : "text-fg-secondary",
          )}
        >
          Markdown file
        </button>
      </p>
      <input
        ref={pickerRef}
        type="file"
        accept=".md,.markdown,text/markdown"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void importFile(file);
        }}
      />
    </div>
  );
}
