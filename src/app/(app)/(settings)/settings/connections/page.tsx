import { ConnectionsSettings } from "@/components/layout/settings/connections";

export default async function ConnectionsSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const { connected, error } = await searchParams;
  // Set by the sign-in callback when it sends you back here.
  const outcome = error === "access" ? "missingAccess" : error ? "failed" : connected ? "connected" : null;
  return <ConnectionsSettings outcome={outcome} />;
}
