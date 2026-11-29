"use client";

import { useConvex } from "convex/react";
import { toast } from "sonner";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { handleError } from "@/lib/handle-error";

/*
 * Copying and downloading nodes and projects as markdown. The markdown is
 * built on the server (convex/exports), which has every document's text
 * and chat's messages; here it's put on the clipboard or saved as a file.
 */

/** A file name from a title: "Self-serve pricing" → "self-serve-pricing.md". */
export function markdownFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "untitled"}.md`;
}

/** Saves markdown as a file, through the browser's download. */
function downloadMarkdown(fileName: string, markdown: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** Copy or download a node, or download a project. Each reports its own errors. */
export function useExport() {
  const convex = useConvex();
  return {
    copyNode: (nodeId: Id<"nodes">) =>
      convex
        .query(api.exports.node, { nodeId })
        .then((markdown) => navigator.clipboard.writeText(markdown))
        .then(() => void toast("Copied as markdown"))
        .catch((err) => handleError(err, "Couldn't copy")),
    downloadNode: (nodeId: Id<"nodes">, title: string) =>
      convex
        .query(api.exports.node, { nodeId })
        .then((markdown) => downloadMarkdown(markdownFileName(title), markdown))
        .catch((err) => handleError(err, "Couldn't download")),
    downloadProject: (projectId: Id<"projects">, name: string) =>
      convex
        .query(api.exports.project, { projectId })
        .then((markdown) => downloadMarkdown(markdownFileName(name), markdown))
        .catch((err) => handleError(err, "Couldn't download the project")),
  };
}
