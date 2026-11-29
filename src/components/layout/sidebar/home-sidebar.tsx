"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PartyPopper, Star } from "lucide-react";
import { HomeIcon, LogoIcon } from "@/components/icons/sidebar-toggle";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { ProfileMenu } from "@/components/layout/sidebar/profile-menu";
import { SidebarToggleButton } from "@/components/layout/sidebar/sidebar-toggle-button";
import { CommandPaletteButton } from "@/components/layout/sidebar/command-palette-button";
import { useSidebarCommands } from "@/components/layout/sidebar/use-sidebar-commands";
import { routes } from "@/lib/routes";

/*
 * App sidebar, structured like Pond's:
 *   header   logo tile + name · collapse toggle, new project (on the tab row);
 *            the 24px brand tile (14px m) centres over the nav icons
 *   nav      32px rows, 16px icon, 10px to the label, 13px text
 *   no project list: Home's grid and the tab strip handle projects
 *   footer   account, pinned bottom-left (no divider)
 * Collapses to a 48px icon rail; there the logo tile swaps to the toggle
 * on hover, and sections hide.
 */
// Rows use the shared nav row (nav-row.ts); SidebarMenuButton supplies the
// rest of the layout, so only the size, corners, type and active pill go here.
const row = "h-8 gap-2.5 rounded-2xl text-body-sm font-semimedium data-active:bg-white/50 data-active:shadow-border data-active:hover:bg-white/50";

export function HomeSidebar() {
  const pathname = usePathname();
  useSidebarCommands();

  return (
    <Sidebar collapsible="icon" className="border-none">
      <SidebarHeader className="group/header h-10 flex-row items-center gap-0 py-0 pt-2 pr-3 pl-4 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <Link
          href={routes.home}
          aria-label="Mindmap home"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:group-hover/header:hidden group-data-[collapsible=icon]:group-focus-within/header:hidden"
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-solid text-on-brand-solid">
            <LogoIcon className="h-auto w-3.5" />
          </span>
          <span className="truncate text-body-base font-medium text-fg-primary group-data-[collapsible=icon]:hidden">Mindmap</span>
        </Link>
        <SidebarToggleButton className="group-data-[collapsible=icon]:hidden group-data-[collapsible=icon]:group-hover/header:flex group-data-[collapsible=icon]:group-focus-within/header:flex" />
        <CommandPaletteButton className="group-data-[collapsible=icon]:hidden" />
      </SidebarHeader>

      <SidebarContent className="gap-6 pt-5">
        <SidebarGroup className="px-3 py-0 group-data-[collapsible=icon]:px-2">
          <SidebarMenu className="gap-0.5">
            <SidebarMenuItem>
              <SidebarMenuButton isActive={pathname === routes.home} tooltip="Home" className={row} render={<Link href={routes.home} />}>
                <HomeIcon className="size-4" />
                <span>Home</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip="Starred" className={row}>
                <Star className="size-4" />
                <span>Starred</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        {/* Get started, as an option at the bottom of the nav */}
        <SidebarGroup className="mt-auto px-3 py-0 group-data-[collapsible=icon]:px-2">
          <SidebarMenu className="gap-0.5">
            <SidebarMenuItem>
              <SidebarMenuButton isActive={pathname === routes.getStarted} tooltip="Get started" className={row} render={<Link href={routes.getStarted} />}>
                <PartyPopper className="size-4" />
                <span>Get started</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="mx-4 mb-4 px-0 pt-4 pb-0 group-data-[collapsible=icon]:mx-2">
        <ProfileMenu />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
