import type { ReactNode } from "react";
import { api } from "@convex/api";
import { ProjectShell } from "@/components/project/project-shell";
import { InitialOrgProvider } from "@/components/project/initial-org";
import { fetchAuthQuery } from "@/lib/auth-server";
import { requireOnboarded } from "@/lib/require-onboarded";

export default async function ProjectLayout({
  children,
}: {
  children: ReactNode;
}) {
  // The open tabs come with the page, so the strip is there on first paint
  // (the client's live query takes over once it connects). So do the
  // viewer and their org, for the New project page: fetched here, once,
  // rather than by the page on every visit.
  const [, initialTabs, initialOrg] = await Promise.all([
    requireOnboarded(),
    fetchAuthQuery(api.tabs.list, {}).catch(() => undefined),
    fetchAuthQuery(api.organizations.current, {}).catch(() => undefined),
  ]);

  return (
    <InitialOrgProvider value={initialOrg}>
      <ProjectShell initialTabs={initialTabs}>
        {children}
      </ProjectShell>
    </InitialOrgProvider>
  );
}
