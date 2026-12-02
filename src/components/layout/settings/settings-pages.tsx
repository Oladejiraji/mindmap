import type { ReactNode } from "react";
import { Building2, Plug, SquareUser } from "lucide-react";
import { HotkeysIcon } from "@/components/icons/hotkeys-icon";
import { PreferencesIcon } from "@/components/icons/preferences-icon";
import { UserAvatar } from "@/components/shared/user-avatar";
import type { Command } from "@/lib/commands/types";
import { routes } from "@/lib/routes";
import type { ShortcutId } from "@/lib/shortcuts";

/**
 * The settings pages that exist, in nav order: for the settings tab and the
 * command palette. Icons take their colour from where they're shown.
 */
export const SETTINGS_PAGES: readonly { href: string; title: string; icon: ReactNode; shortcut: ShortcutId }[] = [
  { href: routes.settingsAccount, title: "Account", icon: <UserAvatar size={16} />, shortcut: "go-account" },
  { href: routes.settingsPreferences, title: "Preferences", icon: <PreferencesIcon className="size-4" />, shortcut: "go-preferences" },
  { href: routes.settingsHotkeys, title: "Hotkeys", icon: <HotkeysIcon className="size-4" />, shortcut: "go-hotkeys" },
  { href: routes.settingsConnections, title: "Connections", icon: <Plug className="size-4" />, shortcut: "go-connections" },
  { href: routes.settingsWorkspace, title: "Workspace", icon: <Building2 className="size-4" />, shortcut: "go-workspace" },
  { href: routes.settingsTeams, title: "Teams", icon: <SquareUser className="size-4" />, shortcut: "go-teams" },
];

/** A command per settings page: listed first on settings, and everywhere else with the global ones. */
export function settingsCommands(go: (href: string) => void): Command[] {
  return SETTINGS_PAGES.map((page) => ({
    id: `settings:${page.href}`,
    title: `${page.title} settings`,
    group: "navigation",
    shortcut: page.shortcut,
    keywords: ["settings", "preferences"],
    icon: page.icon,
    run: () => go(page.href),
  }));
}
