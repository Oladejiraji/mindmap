"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useMutation } from "convex/react";
import { api } from "@convex/api";
import type { Doc } from "@convex/dataModel";
import { NodesIcon } from "@/components/icons/nodes-icon";
import { Skeleton } from "@/components/ui/skeleton";
import { Tip } from "@/components/ui/tooltip";
import { formatRelativeTime } from "@/lib/format-time";
import { handleError } from "@/lib/handle-error";
import { renameProjectOptimistic } from "@/lib/optimistic";
import { projectIdFromPath } from "@/lib/routes";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { NodeList } from "./node-list";

/*
 * The project card over the canvas, top left: the project's name (click
 * to rename) and its nodes, each opening in focus. Folds to an icon.
 */
export function ProjectPanel() {
  const projectId = projectIdFromPath(usePathname());
  const [open, setOpen] = useState(false);
  const { data: project, isPending } = useAuthedConvexQuery(api.projects.get, projectId ? { projectId } : "skip");
  if (!projectId) return null;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="popLayout" initial={false}>
        {open ? (
          <motion.div
            key="card"
            className="absolute top-3 left-3 z-10 w-56"
            style={{ transformOrigin: "top left" }}
            initial={{ opacity: 0, scale: 0.9, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{
              opacity: 0,
              scale: 0.97,
              filter: "blur(4px)",
              transition: { duration: 0.12, ease: "easeOut" },
            }}
            transition={{ type: "spring", duration: 0.4, bounce: 0.18 }}
          >
            <div className="overflow-hidden rounded-4xl bg-white shadow-default">
              <PanelHeader project={project} isPending={isPending} onHide={() => setOpen(false)} />
              <div className="border-t border-border/40 px-2 py-2">
                <p className="px-2 pb-1.5 text-caption-base font-medium text-fg-tertiary">Nodes</p>
                {isPending || !project ? (
                  <div className="flex flex-col gap-1 px-2">
                    <Skeleton className="h-5 w-full" />
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="h-5 w-5/6" />
                  </div>
                ) : (
                  <NodeList projectId={project._id} />
                )}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="icon"
            className="absolute top-3 left-3 z-10"
            style={{ transformOrigin: "top left" }}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.1, ease: "easeOut" } }}
            transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
          >
            <Tip label={project?.name ?? "Project"} side="bottom">
              <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Show project nodes"
                aria-expanded={false}
                className="flex size-9 cursor-pointer items-center justify-center rounded-xl bg-transparent-hover text-fg-secondary outline-none transition-colors hover:bg-component hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <NodesIcon className="size-4" />
              </button>
            </Tip>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

function PanelHeader({
  project,
  isPending,
  onHide,
}: {
  project: Doc<"projects"> | null | undefined;
  isPending: boolean;
  onHide: () => void;
}) {
  const renameProject = useMutation(api.projects.rename).withOptimisticUpdate(renameProjectOptimistic);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const startEditing = () => {
    setDraft(project?.name || "");
    setIsEditing(true);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  const commitRename = () => {
    const next = draft.trim();
    if (project && next && next !== project.name) {
      renameProject({ projectId: project._id, name: next }).catch((err) => handleError(err, "Failed to rename"));
    }
    setIsEditing(false);
  };

  return (
    <div className="flex w-full items-center gap-2 p-3">
      <button
        type="button"
        onClick={onHide}
        aria-label="Hide project nodes"
        aria-expanded
        className="-m-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-secondary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <NodesIcon className="size-4" />
      </button>
      <div className="min-w-0 flex-1 text-left">
        {isPending ? (
          <Skeleton className="h-4 w-24" />
        ) : (
          <>
            {isEditing ? (
              <input
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitRename();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setIsEditing(false);
                  }
                }}
                className="flex h-3 w-full min-w-0 items-center rounded bg-foreground/5 px-1 text-caption-lg/[12px] font-medium text-fg-primary shadow-border outline-none"
              />
            ) : (
              <p
                role="button"
                tabIndex={0}
                onClick={startEditing}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    startEditing();
                  }
                }}
                className="cursor-text truncate rounded px-1 text-caption-lg/[12px] font-medium text-fg-primary transition-[background-color,box-shadow] duration-200 shadow-[0_0_0_1px_transparent] hover:bg-foreground/5 hover:shadow-border"
              >
                {project?.name ?? "Untitled"}
              </p>
            )}
            <p className="mt-1.5 px-1 text-caption-lg/[12px] text-fg-tertiary">
              {formatRelativeTime(project?._creationTime ?? 0)}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
