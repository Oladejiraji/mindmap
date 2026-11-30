"use client";

import { useRouter } from "next/navigation";
import { Menu } from "@base-ui/react/menu";
import { Download, PartyPopper } from "lucide-react";
import type { Doc } from "@convex/dataModel";
import { HomeIcon, LogoIcon } from "@/components/icons/sidebar-toggle";
import { AccountMenuItems } from "@/components/layout/sidebar/profile-menu";
import { popupDivider, popupRow, popupSection, popupSurface } from "@/components/layout/sidebar/popover-styles";
import { useExport } from "@/lib/export-markdown";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/**
 * The app icon on a canvas page, opening what the sidebar holds elsewhere:
 * Home, Get started, this project's export, and the account menu.
 */
export function AppMenu({ project }: { project?: Doc<"projects"> }) {
  const router = useRouter();
  const exports = useExport();

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label="Main menu"
        className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl outline-none transition-colors hover:bg-transparent-hover focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-transparent-hover"
      >
        <span className="flex size-6 items-center justify-center rounded-md bg-brand-solid text-on-brand-solid">
          <LogoIcon className="h-auto w-3.5" />
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={8} alignOffset={-6} className="z-50">
          <Menu.Popup className={cn(popupSurface, "w-56")}>
            <div className={popupSection}>
              <Menu.Item className={popupRow} onClick={() => router.push(routes.home)}>
                <HomeIcon />
                Back to Home
              </Menu.Item>
              <Menu.Item className={popupRow} onClick={() => router.push(routes.getStarted)}>
                <PartyPopper />
                Get started
              </Menu.Item>
              <Menu.Item
                className={cn(popupRow, "data-disabled:cursor-default data-disabled:text-fg-disabled")}
                disabled={!project}
                onClick={() => project && void exports.downloadProject(project._id, project.name)}
              >
                <Download />
                Download as markdown
              </Menu.Item>
            </div>
            <Menu.Separator className={popupDivider} />
            <AccountMenuItems />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
