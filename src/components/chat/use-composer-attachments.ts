"use client";

import { useEffect, useRef, useState } from "react";
import { useAction, useMutation } from "convex/react";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { parseLink, PROVIDERS } from "@convex-lib/integrations";
import { MAX_DROPPED } from "@/lib/dropped-files";
import { mediaExtras, screenFiles, type MediaExtras, type Refused, type ScreenedFile } from "@/lib/prepare-files";
import { uploadToStorage } from "@/lib/upload";
import { showError } from "@/lib/toast";
import type { TileData } from "./attachment-tiles";

/*
 * Files attached in a composer. Each becomes a node to the chat's left,
 * connected into it, so the chat reads it the way it reads anything
 * connected (files.addFiles / nodes.importDocuments with connectTo). Its
 * tile shows at once, with a local preview.
 *
 * With a chat to attach to, each file uploads and becomes a node right
 * away (a spinner on its tile until then). Without one (the New project
 * page, before the project exists), files wait in the composer, ready,
 * and `commit` makes their nodes once the chat does.
 *
 * A pasted link to a doc (a Google Doc…) is attached the same way, as a
 * linked doc (linkedDocs.add), read when its node is made.
 *
 * Removing a tile deletes its node, if it has one; sending keeps the nodes
 * and records them on the message.
 */

type Target = { projectId: Id<"projects">; chatId: Id<"nodes"> };

type Attachment = TileData & {
  /** Its node, once made. */
  nodeId?: Id<"nodes">;
  /** Local previews to let go of when the tile goes. */
  objectUrls: string[];
};

/** What an attachment needs to become a node: a file, read once it's attached, or a doc's link. */
type Prepared =
  | { kind: "file"; screened: ScreenedFile; content?: string; extras?: MediaExtras }
  | { kind: "link"; url: string };

export function useComposerAttachments(target: Target | null) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [refused, setRefused] = useState<Refused[]>([]);
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const addFiles = useMutation(api.files.addFiles);
  const importDocuments = useMutation(api.nodes.importDocuments);
  const addLinkedDoc = useAction(api.linkedDocs.add);
  const removeNodes = useMutation(api.nodes.remove);
  // Each tile's file, read and ready, by key.
  const preparedRef = useRef(new Map<string, Promise<Prepared>>());
  // Tiles removed while their node was being made: it's deleted once it is.
  const removedRef = useRef(new Set<string>());
  // The latest list, for letting go of local previews on unmount.
  const latestRef = useRef(attachments);
  useEffect(() => {
    latestRef.current = attachments;
  });
  useEffect(() => () => latestRef.current.forEach((a) => a.objectUrls.forEach((url) => URL.revokeObjectURL(url))), []);

  const update = (key: string, patch: Partial<Attachment>) =>
    setAttachments((list) =>
      list.map((a) => (a.key === key ? { ...a, ...patch, objectUrls: [...a.objectUrls, ...(patch.objectUrls ?? [])] } : a)),
    );
  const drop = (key: string) => {
    preparedRef.current.delete(key);
    setAttachments((list) => {
      list.find((a) => a.key === key)?.objectUrls.forEach((url) => URL.revokeObjectURL(url));
      return list.filter((a) => a.key !== key);
    });
  };

  /** Reads what the file's node needs, showing it on the tile as it comes (a document's lines, a PDF's first page). */
  const prepare = async (key: string, screened: ScreenedFile): Promise<Prepared> => {
    if (screened.kind === "document") {
      const content = await screened.file.text();
      update(key, { excerpt: content.slice(0, 200) });
      return { kind: "file", screened, content };
    }
    const extras = await mediaExtras(screened.file, screened.kind);
    if (extras.preview) {
      const thumbnail = URL.createObjectURL(extras.preview);
      update(key, { thumbnail, pageCount: extras.pageCount, objectUrls: [thumbnail] });
    }
    return { kind: "file", screened, extras };
  };

  /** Uploads a prepared file, or reads a linked doc, and makes its node, connected into the chat. */
  const makeNode = async (key: string, prepared: Prepared, to: Target) => {
    if (prepared.kind === "link") {
      const added = await addLinkedDoc({ projectId: to.projectId, connectTo: to.chatId, url: prepared.url });
      update(key, { title: added.title });
      return added.nodeId;
    }
    const { screened: { file, kind, title }, content, extras = {} } = prepared;
    if (kind === "document") {
      const [nodeId] = await importDocuments({ projectId: to.projectId, connectTo: to.chatId, documents: [{ title, content: content ?? "" }] });
      return nodeId;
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
    return result.nodeIds[0];
  };

  /** Makes one tile's node; a tile removed meanwhile has its node deleted instead. */
  const nodeFor = async (key: string, to: Target): Promise<Id<"nodes"> | null> => {
    const prepared = preparedRef.current.get(key);
    if (!prepared) return null;
    update(key, { busy: true });
    let nodeId: Id<"nodes">;
    try {
      nodeId = await makeNode(key, await prepared, to);
    } catch (err) {
      // The tile stays, ready to try again.
      update(key, { busy: false });
      throw err;
    }
    if (removedRef.current.delete(key)) {
      void removeNodes({ nodeIds: [nodeId] }).catch(() => {});
      return null;
    }
    update(key, { nodeId, busy: false });
    return nodeId;
  };

  /** Attaches files: screened first, then each is read (and, with a chat, made into a node) on its own. */
  const attach = async (files: File[]) => {
    const room = MAX_DROPPED - attachments.length;
    const { accepted, refused: rejected, overflow } = await screenFiles(files.slice(0, Math.max(0, room)));
    if (rejected.length) setRefused(rejected);
    if (overflow || files.length > room) showError(`A message can have up to ${MAX_DROPPED} files.`);
    for (const screened of accepted) {
      const key = crypto.randomUUID();
      const thumbnail = screened.kind === "image" ? URL.createObjectURL(screened.file) : undefined;
      setAttachments((list) => [
        ...list,
        { key, kind: screened.kind, title: screened.title, thumbnail, busy: true, objectUrls: thumbnail ? [thumbnail] : [] },
      ]);
      const prepared = prepare(key, screened);
      preparedRef.current.set(key, prepared);
      const done = target ? nodeFor(key, target) : prepared.then(() => update(key, { busy: false }));
      void done.catch((err: unknown) => {
        removedRef.current.delete(key);
        drop(key);
        showError(err, `Couldn't attach ${screened.title}`);
      });
    }
  };

  /** Attaches a pasted link to a doc. In the New project page, it's read when the message is sent. */
  const attachLink = (url: string) => {
    const link = parseLink(url);
    if (!link) return;
    if (attachments.length >= MAX_DROPPED) {
      showError(`A message can have up to ${MAX_DROPPED} files.`);
      return;
    }
    const key = crypto.randomUUID();
    const title = PROVIDERS[link.provider].noun;
    setAttachments((list) => [
      ...list,
      { key, kind: "linkedDoc", provider: link.provider, title, busy: !!target, objectUrls: [] },
    ]);
    preparedRef.current.set(key, Promise.resolve({ kind: "link", url }));
    if (!target) return;
    void nodeFor(key, target).catch((err: unknown) => {
      removedRef.current.delete(key);
      drop(key);
      showError(err, "Couldn't attach that doc");
    });
  };

  /**
   * Makes the nodes of files still waiting for a chat, now that it exists,
   * and returns every attached node, in order. Throws if one fails; its
   * tile stays, so sending again tries it again.
   */
  const commit = async (to: Target): Promise<Id<"nodes">[]> => {
    const ids = await Promise.all(attachments.map((a) => a.nodeId ?? nodeFor(a.key, to)));
    return ids.filter((id): id is Id<"nodes"> => !!id);
  };

  /** Takes a tile off, deleting its node (now, or once it's made). */
  const remove = (key: string) => {
    const attachment = attachments.find((a) => a.key === key);
    if (!attachment) return;
    if (attachment.nodeId) {
      void removeNodes({ nodeIds: [attachment.nodeId] }).catch((err) => showError(err, "Couldn't remove that file"));
    } else if (target) {
      removedRef.current.add(key);
    }
    drop(key);
  };

  /** After sending: the tiles go, their nodes stay. */
  const clear = () => {
    attachments.forEach((a) => a.objectUrls.forEach((url) => URL.revokeObjectURL(url)));
    preparedRef.current.clear();
    setAttachments([]);
  };

  return {
    tiles: attachments as TileData[],
    /** The attached nodes made so far, in order. */
    nodeIds: attachments.flatMap((a) => (a.nodeId ? [a.nodeId] : [])),
    /** Still reading or uploading: sending waits. */
    busy: attachments.some((a) => a.busy),
    /** Which node a tile made, to open it. */
    nodeOf: (key: string) => attachments.find((a) => a.key === key)?.nodeId,
    attach,
    attachLink,
    commit,
    remove,
    clear,
    refused,
    clearRefused: () => setRefused([]),
  };
}
