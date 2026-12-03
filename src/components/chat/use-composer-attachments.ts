"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "@convex/api";
import { createComposerAttachments, type Target } from "@/lib/composer-attachments";
import { mediaExtras, screenFiles } from "@/lib/prepare-files";
import { uploadToStorage } from "@/lib/upload";
import { showError } from "@/lib/toast";

/**
 * A composer's attachments (lib/composer-attachments), with Convex to make
 * their nodes: files.addFiles / nodes.importDocuments / linkedDocs.add,
 * each connected into the chat. `target` is the chat, or null on the New
 * project page, before it exists.
 */
export function useComposerAttachments(target: Target | null) {
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const addFiles = useMutation(api.files.addFiles);
  const importDocuments = useMutation(api.nodes.importDocuments);
  const addLinkedDoc = useAction(api.linkedDocs.add);
  const removeNodes = useMutation(api.nodes.remove);

  const [store] = useState(() =>
    createComposerAttachments({
      screen: screenFiles,
      mediaExtras,
      makeNode: async (prepared, to) => {
        if (prepared.kind === "link") {
          return await addLinkedDoc({ projectId: to.projectId, connectTo: to.chatId, url: prepared.url });
        }
        const { screened: { file, kind, title }, content, extras = {} } = prepared;
        if (kind === "document") {
          const [nodeId] = await importDocuments({
            projectId: to.projectId,
            connectTo: to.chatId,
            documents: [{ title, content: content ?? "" }],
          });
          return { nodeId };
        }
        const upload = (blob: Blob) => uploadToStorage(() => generateUploadUrl(), blob);
        const [storageId, previewStorageId] = await Promise.all([upload(file), extras.preview && upload(extras.preview)]);
        const result = await addFiles({
          projectId: to.projectId,
          connectTo: to.chatId,
          files: [
            {
              storageId,
              title,
              ...(extras.size && { size: extras.size }),
              ...(previewStorageId && { previewStorageId }),
              ...(extras.pageCount !== undefined && { pageCount: extras.pageCount }),
            },
          ],
        });
        if ("error" in result) throw new Error(result.error);
        return { nodeId: result.nodeIds[0] };
      },
      removeNodes: (nodeIds) => removeNodes({ nodeIds }),
      objectUrl: (blob) => URL.createObjectURL(blob),
      revokeUrl: (url) => URL.revokeObjectURL(url),
      showError,
    }),
  );
  const { tiles, nodeIds, busy, refused } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  // Lets go of local previews and the link timer when the composer goes.
  useEffect(() => () => store.dispose(), [store]);

  return {
    tiles,
    /** The attached nodes made so far, in order. */
    nodeIds,
    /** Still reading or uploading: sending waits. */
    busy,
    /** Which node a tile made, to open it. */
    nodeOf: store.nodeOf,
    attach: (files: File[]) => store.attach(files, target),
    draftChanged: (text: string, pasted: boolean) => store.draftChanged(text, pasted, target),
    commit: store.commit,
    remove: store.remove,
    clear: store.clear,
    refused,
    clearRefused: store.clearRefused,
  };
}
