"use client";

import { Suspense, type ReactNode } from "react";
import { ProjectPanel } from "./project-panel";
import { TabStrip, type OpenTabs } from "@/components/layout/tabs/tab-strip";
import { MobileTabBar } from "@/components/layout/tabs/mobile-tab-bar";

/*
 * Shell for project pages: the tab strip and the page as one card under
 * it. No sidebar: the canvas gets the width, and the project card over it
 * (ProjectPanel) holds the app menu. A node in focus takes over the card.
 */
export function ProjectShell({
  initialTabs,
  children,
}: {
  /** The open tabs, fetched on the server. */
  initialTabs?: OpenTabs;
  children: ReactNode;
}) {
  return (
    <div className="@container flex h-svh min-w-0 overflow-hidden bg-sidebar px-1 pb-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Phones get a bar with a tab switcher instead of the strip. */}
        <MobileTabBar initialTabs={initialTabs} />
        <TabStrip initialTabs={initialTabs} />
        {/* The strip draws this card's surface (with the active tab, its
            outline and shadow) behind it. The card paints the same
            background too, so it's there before the surface is measured. */}
        {/* data-page-card: the phone's tab switcher grows a card into it. */}
        <div
          data-page-card
          className="relative z-2 min-h-0 min-w-0 flex-1 overflow-hidden rounded-3xl bg-background bg-(image:--gradient-panel)"
        >
          {children}
          {/* Reads the query (the node in focus), so it needs Suspense. */}
          <Suspense>
            <ProjectPanel />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
