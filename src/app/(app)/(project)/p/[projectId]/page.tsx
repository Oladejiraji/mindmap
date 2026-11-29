"use client";

import { Suspense, use, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { ProjectCanvas } from "@/components/canvas/project-canvas";

export default function ProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId: id } = use(params);
  const projectId = id as Id<"projects">;
  const openTab = useMutation(api.tabs.open);

  // However you got here (Home, a link, search), the project you're
  // looking at has a tab. Shown at once from the cached project list so
  // the strip doesn't shift when the server answers.
  useEffect(() => {
    openTab
      .withOptimisticUpdate((store) => {
        const tabs = store.getQuery(api.tabs.list, {});
        if (!tabs || tabs.some((t) => t.project._id === projectId)) return;
        const project = store.getQuery(api.projects.list, {})?.find((p) => p._id === projectId);
        if (!project) return;
        store.setQuery(api.tabs.list, {}, [
          ...tabs,
          { _id: `pending-${projectId}` as Id<"tabs">, pinned: false, project, focus: null },
        ]);
      })({ projectId })
      // Not your project or gone: the canvas shows that, no tab needed.
      .catch(() => {});
  }, [openTab, projectId]);

  // Both read the query string, so they need a Suspense boundary.
  return (
    <Suspense>
      <SaveFocus projectId={projectId} />
      <ProjectCanvas projectId={projectId} />
    </Suspense>
  );
}

/**
 * Saves the node in focus (or the canvas) whenever it changes, so the
 * project's tab, Home and a later visit bring you back to it. The tab's
 * link updates at once.
 */
function SaveFocus({ projectId }: { projectId: Id<"projects"> }) {
  const focus = (useSearchParams().get("focus") as Id<"nodes"> | null) ?? null;
  const save = useMutation(api.projectViews.save);
  // Syncs the URL (outside React state) to the server, once per change.
  useEffect(() => {
    save
      .withOptimisticUpdate((store) => {
        const tabs = store.getQuery(api.tabs.list, {});
        if (tabs) store.setQuery(api.tabs.list, {}, tabs.map((t) => (t.project._id === projectId ? { ...t, focus } : t)));
      })({ projectId, focus })
      .catch(() => {});
  }, [save, projectId, focus]);
  return null;
}
