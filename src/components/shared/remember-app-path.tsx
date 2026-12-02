"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { routes } from "@/lib/routes";
import { rememberAppPath } from "@/lib/last-app-path";

/** Remembers each page you visit outside settings, for settings' "Back to app". */
export function RememberAppPath() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  // Syncs to the browser's session storage, outside React.
  useEffect(() => {
    if (pathname.startsWith(routes.settings)) return;
    rememberAppPath(search ? `${pathname}?${search}` : pathname);
  }, [pathname, search]);
  return null;
}
