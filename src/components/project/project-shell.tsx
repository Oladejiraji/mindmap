"use client";

import { Suspense, type ReactNode } from "react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { HomeSidebar } from "@/components/layout/sidebar/home-sidebar";
import { ProjectPanel } from "./project-panel";
import { TabStrip, type OpenTabs } from "@/components/layout/tabs/tab-strip";
import { MobileTabBar } from "@/components/layout/tabs/mobile-tab-bar";

/*
 * Shell for project pages: the collapsible app sidebar, the tab strip and
 * the page as one card on the shell. The canvas is the whole page; a node
 * in focus takes over that card.
 */
export function ProjectShell({
  defaultOpen,
  initialTabs,
  children,
}: {
  defaultOpen: boolean;
  /** The open tabs, fetched on the server. */
  initialTabs?: OpenTabs;
  children: ReactNode;
}) {
  return (
    <SidebarProvider
      defaultOpen={defaultOpen}
      className="h-svh overflow-hidden bg-sidebar"
    >
      <HomeSidebar />
      <div className="@container flex min-h-0 min-w-0 flex-1 pr-1 pb-1">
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
    </SidebarProvider>
  );
}
