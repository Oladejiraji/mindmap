import type { Id } from "@convex/dataModel";

/**
 * Uploads a file straight to Convex storage and returns its storage id.
 * Each upload asks for a fresh URL: they expire an hour after they're made.
 */
export async function uploadToStorage(generateUploadUrl: () => Promise<string>, blob: Blob): Promise<Id<"_storage">> {
  const url = await generateUploadUrl();
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
  if (!response.ok) throw new Error("An upload failed");
  return ((await response.json()) as { storageId: Id<"_storage"> }).storageId;
}
