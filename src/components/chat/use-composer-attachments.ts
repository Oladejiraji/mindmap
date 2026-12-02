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
 * A link to a doc (a Google Doc…) in the message stays as text you can
 * edit, and is attached the same way while it's there, as a linked doc
 * (linkedDocs.add): pasted, at once; typed or edited, once you pause.
 * Editing it swaps the tile, deleting it takes the tile off, and taking
 * the tile off (its ✕) leaves the link as plain text.
 *
 * Removing a tile deletes its node, if it has one; sending keeps the nodes
 * and records them on the message.
 */

/** How long typing pauses before links typed or edited in the message are attached. */
const LINK_PAUSE_MS = 600;

/** The doc links in a message, once each, keyed by the doc ("googleDocs:<id>"), so editing the rest of a link keeps its tile. */
function docLinksIn(text: string): Map<string, string> {
  const links = new Map<string, string>();
  for (const url of text.match(/https?:\/\/[^\s<>()[\]]+/g) ?? []) {
    const link = parseLink(url);
    if (link && !links.has(`${link.provider}:${link.externalId}`)) links.set(`${link.provider}:${link.externalId}`, url);
  }
  return links;
}

type Target = { projectId: Id<"projects">; chatId: Id<"nodes"> };

type Attachment = TileData & {
  /** Its node, once made. */
  nodeId?: Id<"nodes">;
  /** A linked doc's doc, from a link in the message ("googleDocs:<id>"). */
  doc?: string;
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
  // Each tile's file, read and ready, by key: one per tile, so also what counts toward the limit.
  const preparedRef = useRef(new Map<string, Promise<Prepared>>());
  // Tiles removed while their node was being made: it's deleted once it is.
  const removedRef = useRef(new Set<string>());
  // Kept as they change, not at the next render, so sending right after
  // a link's typed still waits for its node: each tile's node, and the
  // ones being made.
  const nodeIdsRef = useRef(new Map<string, Id<"nodes">>());
  const pendingRef = useRef(new Map<string, Promise<Id<"nodes"> | null>>());
  // The message's links with a tile, by doc; and the ones whose tile was
  // taken off, left as text until they leave the message.
  const linkTilesRef = useRef(new Map<string, string>());
  const dismissedRef = useRef(new Set<string>());
  const linkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The message as last seen (its visible text), for attaching links typed just before sending.
  const textRef = useRef("");
  // Links that couldn't be attached (no such doc): their tile says so, and sending leaves them as text.
  const failedRef = useRef(new Set<string>());
  // The latest list, for letting go of local previews on unmount.
  const latestRef = useRef(attachments);
  useEffect(() => {
    latestRef.current = attachments;
  });
  useEffect(
    () => () => {
      latestRef.current.forEach((a) => a.objectUrls.forEach((url) => URL.revokeObjectURL(url)));
      if (linkTimerRef.current) clearTimeout(linkTimerRef.current);
    },
    [],
  );

  const update = (key: string, patch: Partial<Attachment>) =>
    setAttachments((list) =>
      list.map((a) => (a.key === key ? { ...a, ...patch, objectUrls: [...a.objectUrls, ...(patch.objectUrls ?? [])] } : a)),
    );
  /** Forgets a tile's bookkeeping (not its place in the list). */
  const forget = (key: string) => {
    preparedRef.current.delete(key);
    nodeIdsRef.current.delete(key);
    failedRef.current.delete(key);
    for (const [doc, tile] of linkTilesRef.current) if (tile === key) linkTilesRef.current.delete(doc);
  };
  const drop = (key: string) => {
    forget(key);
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

  /**
   * Makes one tile's node, once: asked again while it's being made, the
   * same promise. A tile removed meanwhile has its node deleted instead.
   */
  const nodeFor = (key: string, to: Target): Promise<Id<"nodes"> | null> => {
    const pending = pendingRef.current.get(key);
    if (pending) return pending;
    const making = makeTileNode(key, to).finally(() => pendingRef.current.delete(key));
    pendingRef.current.set(key, making);
    return making;
  };

  const makeTileNode = async (key: string, to: Target): Promise<Id<"nodes"> | null> => {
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
    nodeIdsRef.current.set(key, nodeId);
    update(key, { nodeId, busy: false });
    return nodeId;
  };

  /** Attaches files: screened first, then each is read (and, with a chat, made into a node) on its own. */
  const attach = async (files: File[]) => {
    const { accepted, refused: rejected, overflow } = await screenFiles(files.slice(0, MAX_DROPPED));
    if (rejected.length) setRefused(rejected);
    // Counted after screening, with links and anything attached meanwhile, so the limit holds.
    const room = Math.max(0, MAX_DROPPED - preparedRef.current.size);
    if (overflow || files.length > MAX_DROPPED || accepted.length > room) showError(`A message can have up to ${MAX_DROPPED} files.`);
    for (const screened of accepted.slice(0, room)) {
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

  /**
   * Attaches a link in the message. In the New project page, it's read when
   * the message is sent. `replacing`: the tile of the link it was edited
   * from, whose place it takes.
   */
  const attachLink = (doc: string, url: string, replacing?: string) => {
    const link = parseLink(url);
    // Past the limit, a link just stays text.
    if (!link || (!replacing && preparedRef.current.size >= MAX_DROPPED)) return;
    const key = crypto.randomUUID();
    linkTilesRef.current.set(doc, key);
    const tile: Attachment = {
      key,
      kind: "linkedDoc",
      provider: link.provider,
      title: PROVIDERS[link.provider].noun,
      doc,
      busy: !!target,
      objectUrls: [],
    };
    setAttachments((list) => {
      const at = replacing ? list.findIndex((a) => a.key === replacing) : -1;
      if (at === -1) return [...list, tile];
      return list.map((a, i) => (i === at ? { ...tile, slot: a.slot ?? a.key } : a));
    });
    preparedRef.current.set(key, Promise.resolve({ kind: "link", url }));
    if (!target) return;
    void nodeFor(key, target).catch(() => {
      // Its tile says so until the link's fixed or deleted, which swaps or removes it.
      removedRef.current.delete(key);
      failedRef.current.add(key);
      update(key, { busy: false, problem: "Couldn't load this doc" });
    });
  };

  /** Brings the tiles in line with the links in the message: a tile for each new one, none for one that's gone. */
  const syncLinks = (text: string) => {
    if (linkTimerRef.current) clearTimeout(linkTimerRef.current);
    linkTimerRef.current = null;
    const links = docLinksIn(text);
    for (const doc of dismissedRef.current) if (!links.has(doc)) dismissedRef.current.delete(doc);
    const gone = [...linkTilesRef.current].filter(([doc]) => !links.has(doc)).map(([, key]) => key);
    const added = [...links].filter(([doc]) => !linkTilesRef.current.has(doc) && !dismissedRef.current.has(doc));
    // A link that changed takes its old tile's place, so editing it updates that tile.
    added.forEach(([doc, url], i) => {
      const old = gone[i];
      if (old) release(old);
      attachLink(doc, url, old);
    });
    gone.slice(added.length).forEach(detach);
  };

  /** The message changed: its links are attached at once if pasted, or once typing pauses. */
  const draftChanged = (text: string, pasted: boolean) => {
    textRef.current = text;
    if (pasted) return syncLinks(text);
    if (linkTimerRef.current) clearTimeout(linkTimerRef.current);
    linkTimerRef.current = setTimeout(() => syncLinks(text), LINK_PAUSE_MS);
  };

  /**
   * Before sending: attaches links typed just before, waits for nodes still
   * being made, and makes those of files waiting for a chat (the New
   * project page, now that it exists). Returns every attached node, in
   * order. A link that won't load is left out, its tile saying why; a file
   * that fails throws, its tile staying so sending again tries it again.
   */
  const commit = async (to: Target): Promise<Id<"nodes">[]> => {
    // Links typed just before sending are attached first.
    syncLinks(textRef.current);
    const keys = [...preparedRef.current.keys()].filter((key) => !failedRef.current.has(key));
    const links = new Set(linkTilesRef.current.values());
    const ids = await Promise.all(
      keys.map(
        (key) =>
          nodeIdsRef.current.get(key) ??
          nodeFor(key, to).catch((err: unknown) => {
            // A link that won't load is sent as text, its tile saying why; a file that fails stops the send.
            if (!links.has(key)) throw err;
            failedRef.current.add(key);
            update(key, { busy: false, problem: "Couldn't load this doc" });
            return null;
          }),
      ),
    );
    return ids.filter((id): id is Id<"nodes"> => !!id);
  };

  /** Deletes a tile's node (now, or once it's made) and forgets it, leaving its place in the list. */
  const release = (key: string) => {
    const nodeId = nodeIdsRef.current.get(key);
    if (nodeId) {
      void removeNodes({ nodeIds: [nodeId] }).catch((err) => showError(err, "Couldn't remove that file"));
    } else if (target && pendingRef.current.has(key)) {
      removedRef.current.add(key);
    }
    forget(key);
  };

  /** Takes a tile off, deleting its node. */
  const detach = (key: string) => {
    release(key);
    drop(key);
  };

  /** Its ✕: off it comes, and a link's stays in the message as plain text. */
  const remove = (key: string) => {
    const doc = attachments.find((a) => a.key === key)?.doc;
    if (doc) dismissedRef.current.add(doc);
    detach(key);
  };

  /** After sending: the tiles go, their nodes stay. */
  const clear = () => {
    attachments.forEach((a) => a.objectUrls.forEach((url) => URL.revokeObjectURL(url)));
    preparedRef.current.clear();
    nodeIdsRef.current.clear();
    failedRef.current.clear();
    linkTilesRef.current.clear();
    dismissedRef.current.clear();
    textRef.current = "";
    if (linkTimerRef.current) clearTimeout(linkTimerRef.current);
    linkTimerRef.current = null;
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
    draftChanged,
    commit,
    remove,
    clear,
    refused,
    clearRefused: () => setRefused([]),
  };
}
