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
import { handleError } from "@/lib/handle-error";
import { renameProjectOptimistic } from "@/lib/optimistic";
import { projectIdFromPath } from "@/lib/routes";
import { useAuthedConvexQuery } from "@/lib/use-authed-query";
import { cn } from "@/lib/utils";
import { AppMenu } from "./app-menu";
import { NodeList } from "./node-list";

/*
 * The project's card over the canvas, top left (after Figma's): the app
 * menu, the project's name (click to rename) and a toggle that shows its
 * nodes under it, each opening in focus. Canvas pages have no sidebar;
 * this card is their way around.
 */
export function ProjectPanel() {
  const projectId = projectIdFromPath(usePathname());
  const [open, setOpen] = useState(false);
  const { data: project, isPending } = useAuthedConvexQuery(api.projects.get, projectId ? { projectId } : "skip");
  if (!projectId) return null;

  return (
    <MotionConfig reducedMotion="user">
      {/* As wide as the title needs, up to 24rem (or the page, on narrow screens). */}
      <div
        className="absolute top-3 left-3 z-10 w-max max-w-[min(24rem,calc(100%-1.5rem))] overflow-hidden rounded-3xl bg-white shadow-default">
        <div className="flex h-11 items-center gap-1 px-1.5">
          <AppMenu project={project ?? undefined} />
          <ProjectName project={project} isPending={isPending} />
          <Tip label={open ? "Hide nodes" : "Show nodes"} side="bottom">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-label={open ? "Hide nodes" : "Show nodes"}
              aria-expanded={open}
              className={cn(
                "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-fg-tertiary outline-none transition-colors hover:bg-transparent-hover hover:text-fg-primary focus-visible:ring-3 focus-visible:ring-ring/50",
                open && "bg-transparent-hover text-fg-primary",
              )}
            >
              <NodesIcon className="size-4" />
            </button>
          </Tip>
        </div>
        {/* Not RenderIf: AnimatePresence has to see the list leave to animate it out. */}
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="nodes"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0, transition: { duration: 0.12, ease: "easeOut" } }}
              transition={{ type: "spring", duration: 0.35, bounce: 0 }}
            >
              {/* Open, the card is at least 14rem wide so a short title doesn't squeeze the list. */}
              <div className="max-h-[60vh] min-w-56 overflow-y-auto border-t border-border/40 px-2 py-2">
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
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

/** The project's name; click to rename it. */
function ProjectName({ project, isPending }: { project: Doc<"projects"> | null | undefined; isPending: boolean }) {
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

  if (isPending) return <Skeleton className="mx-1.5 h-4 w-24" />;

  return (
    <div className="min-w-0 flex-1">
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
          aria-label="Project name"
          // Grows with what you type, up to the card's cap.
          className="h-7 max-w-full min-w-16 field-sizing-content rounded-lg bg-foreground/5 px-1.5 text-body-sm font-medium text-fg-primary shadow-border outline-none"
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
          className="flex h-7 cursor-text items-center truncate rounded-lg px-1.5 text-body-sm font-medium text-fg-primary transition-[background-color,box-shadow] duration-200 shadow-[0_0_0_1px_transparent] hover:bg-foreground/5 hover:shadow-border"
        >
          <span className="truncate">{project?.name || "Untitled"}</span>
        </p>
      )}
    </div>
  );
}
