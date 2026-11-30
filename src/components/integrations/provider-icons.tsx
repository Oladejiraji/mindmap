import type { ComponentType, SVGProps } from "react";
import type { ProviderName } from "@convex-lib/integrations";
import { GoogleDocsIcon } from "@/components/icons/google-docs-icon";

/** Each provider's mark, for linked docs. Beside the backend's registry (convex/lib/integrations). */
export const PROVIDER_ICONS: Record<ProviderName, ComponentType<SVGProps<SVGSVGElement>>> = {
  googleDocs: GoogleDocsIcon,
};
