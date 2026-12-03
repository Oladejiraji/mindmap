import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ClientAuthWatcher } from "@/components/shared/client-auth-watcher";
import { RememberAppPath } from "@/components/shared/remember-app-path";
import { CommandPalette } from "@/components/command-palette/command-palette";
import { ShortcutsPanel } from "@/components/shortcuts-panel/shortcuts-panel";
import { isAuthenticated } from "@/lib/auth-server";
import { routes } from "@/lib/routes";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await isAuthenticated())) {
    redirect(routes.signIn);
  }

  return (
    <>
      <ClientAuthWatcher />
      {/* Reads the query string, so it gets its own Suspense boundary. */}
      <Suspense fallback={null}>
        <RememberAppPath />
      </Suspense>
      <CommandPalette />
      <ShortcutsPanel />
      {children}
    </>
  );
}
