import type { Id } from "@convex/dataModel";
import type { FileKind } from "@convex-lib/files";
import { parseLink, PROVIDERS } from "@convex-lib/integrations";
import type { TileData } from "@/components/chat/attachment-tiles";
import { MAX_DROPPED } from "./dropped-files";
import type { MediaExtras, Refused, ScreenedFile } from "./prepare-files";

/*
 * Files attached in a composer. Each becomes a node to the chat's left,
 * connected into it, so the chat reads it the way it reads anything
 * connected. Its tile shows at once, with a local preview.
 *
 * With a chat to attach to, each file is read and becomes a node right
 * away (a spinner on its tile until then). Without one (the New project
 * page, before the project exists), files wait in the composer, ready,
 * and `commit` makes their nodes once the chat does.
 *
 * A link to a doc (a Google Doc…) in the message stays as text you can
 * edit, and is attached the same way while it's there, as a linked doc:
 * pasted, at once; typed or edited, once you pause. Editing it swaps the
 * tile, deleting it takes the tile off, and taking the tile off (its ✕)
 * leaves the link as plain text.
 *
 * Removing a tile deletes its node, if it has one; sending keeps the nodes
 * and records them on the message.
 *
 * It lives outside React so it changes at once: sending right after a link
 * is typed still sees that link's tile. The state is changed only by
 * `reduce`; the store around it does the reading, uploading and timing.
 * The calls to Convex and the browser come in as `deps`, so it can be tested.
 */

/** How long typing pauses before links typed or edited in the message are attached. */
export const LINK_PAUSE_MS = 600;

/** What a failed link's tile says. */
export const LINK_PROBLEM = "Couldn't load this doc";

export type Target = { projectId: Id<"projects">; chatId: Id<"nodes"> };

/** What an attachment needs to become a node: a file, read once it's attached, or a doc's link. */
export type Prepared =
  | { kind: "file"; screened: ScreenedFile; content?: string; extras?: MediaExtras }
  | { kind: "link"; url: string };

/**
 * Where a tile is:
 * - preparing: its file is being read (no chat to attach to yet)
 * - ready: waiting for a chat, or for sending to try again
 * - making: its node is being made
 * - made: it has its node
 * - failed: a link that won't load; it stays text when sent
 */
type Status = "preparing" | "ready" | "making" | "made" | "failed";

export type Tile = Omit<TileData, "busy" | "problem"> & {
  status: Status;
  /** Its file read, or its link. */
  prepared: Promise<Prepared>;
  /** Its node being made, so it's made once. */
  making?: Promise<Id<"nodes"> | null>;
  nodeId?: Id<"nodes">;
  /** A linked doc's doc, from a link in the message ("googleDocs:<id>"). */
  doc?: string;
  /** Local previews to let go of when the tile goes. */
  objectUrls: string[];
};

export type State = {
  tiles: Tile[];
  /** Links whose tile was taken off, left as text until they leave the message. */
  dismissed: ReadonlySet<string>;
  /** Files that couldn't be attached, and why. */
  refused: Refused[];
};

export type Action =
  /** `replacing`: the tile of the link it was edited from, whose place it takes. */
  | { type: "add"; tile: Tile; replacing?: string }
  | { type: "update"; key: string; patch: Partial<Tile> }
  | { type: "remove"; key: string }
  | { type: "dismiss"; doc: string }
  /** The links in the message: dismissed ones that left it are forgotten. */
  | { type: "linksAre"; docs: ReadonlySet<string> }
  | { type: "refuse"; refused: Refused[] }
  | { type: "clear" };

export const EMPTY: State = { tiles: [], dismissed: new Set(), refused: [] };

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "add": {
      const at = action.replacing ? state.tiles.findIndex((t) => t.key === action.replacing) : -1;
      if (at === -1) return { ...state, tiles: [...state.tiles, action.tile] };
      // It keeps the place, and the slot, of the tile it replaces, so it doesn't spring in again.
      const tiles = state.tiles.map((t, i) => (i === at ? { ...action.tile, slot: t.slot ?? t.key } : t));
      return { ...state, tiles };
    }
    case "update": {
      if (!state.tiles.some((t) => t.key === action.key)) return state;
      const { patch } = action;
      const tiles = state.tiles.map((t) =>
        t.key === action.key ? { ...t, ...patch, objectUrls: [...t.objectUrls, ...(patch.objectUrls ?? [])] } : t,
      );
      return { ...state, tiles };
    }
    case "remove":
      return { ...state, tiles: state.tiles.filter((t) => t.key !== action.key) };
    case "dismiss":
      return { ...state, dismissed: new Set([...state.dismissed, action.doc]) };
    case "linksAre": {
      const dismissed = [...state.dismissed].filter((doc) => action.docs.has(doc));
      return dismissed.length === state.dismissed.size ? state : { ...state, dismissed: new Set(dismissed) };
    }
    case "refuse":
      return { ...state, refused: action.refused };
    case "clear":
      return { ...state, tiles: [], dismissed: new Set() };
  }
}

/** What the composer shows. */
export type Snapshot = {
  tiles: TileData[];
  /** The attached nodes made so far, in order. */
  nodeIds: Id<"nodes">[];
  /** Still reading or uploading: sending waits. */
  busy: boolean;
  refused: Refused[];
};

function snapshotOf(state: State): Snapshot {
  const tiles = state.tiles.map(
    (t): TileData => ({
      key: t.key,
      kind: t.kind,
      title: t.title,
      thumbnail: t.thumbnail,
      excerpt: t.excerpt,
      pageCount: t.pageCount,
      provider: t.provider,
      slot: t.slot,
      busy: t.status === "preparing" || t.status === "making",
      problem: t.status === "failed" ? LINK_PROBLEM : undefined,
    }),
  );
  return {
    tiles,
    nodeIds: state.tiles.flatMap((t) => (t.nodeId ? [t.nodeId] : [])),
    busy: tiles.some((t) => t.busy),
    refused: state.refused,
  };
}

/** The doc links in a message, once each, keyed by the doc ("googleDocs:<id>"), so editing the rest of a link keeps its tile. */
export function docLinksIn(text: string): Map<string, string> {
  const links = new Map<string, string>();
  for (const url of text.match(/https?:\/\/[^\s<>()[\]]+/g) ?? []) {
    const link = parseLink(url);
    if (link && !links.has(`${link.provider}:${link.externalId}`)) links.set(`${link.provider}:${link.externalId}`, url);
  }
  return links;
}

export type AttachmentDeps = {
  /** Which files can be attached, and why the rest can't. */
  screen: (files: File[]) => Promise<{ accepted: ScreenedFile[]; refused: Refused[]; overflow: boolean }>;
  /** An image's or PDF's preview and sizes. */
  mediaExtras: (file: File, kind: FileKind) => Promise<MediaExtras>;
  /** Uploads a file, or reads a linked doc, and makes its node, connected into the chat. */
  makeNode: (prepared: Prepared, to: Target) => Promise<{ nodeId: Id<"nodes">; title?: string }>;
  removeNodes: (nodeIds: Id<"nodes">[]) => Promise<unknown>;
  objectUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
  showError: (error: unknown, fallback?: string) => void;
};

export function createComposerAttachments(deps: AttachmentDeps) {
  let state = EMPTY;
  let snapshot = snapshotOf(state);
  const listeners = new Set<() => void>();
  // The message as last seen (its visible text), for attaching links typed just before sending.
  let text = "";
  let linkTimer: ReturnType<typeof setTimeout> | null = null;

  const dispatch = (action: Action) => {
    const next = reduce(state, action);
    if (next === state) return;
    state = next;
    snapshot = snapshotOf(state);
    listeners.forEach((listener) => listener());
  };
  const tile = (key: string) => state.tiles.find((t) => t.key === key);
  const update = (key: string, patch: Partial<Tile>) => dispatch({ type: "update", key, patch });
  const stopTimer = () => {
    if (linkTimer) clearTimeout(linkTimer);
    linkTimer = null;
  };
  const revokeAll = () => state.tiles.forEach((t) => t.objectUrls.forEach(deps.revokeUrl));

  /** Reads what the file's node needs, showing it on the tile as it comes (a document's lines, a PDF's first page). */
  const prepare = async (key: string, screened: ScreenedFile): Promise<Prepared> => {
    if (screened.kind === "document") {
      const content = await screened.file.text();
      update(key, { excerpt: content.slice(0, 200) });
      return { kind: "file", screened, content };
    }
    const extras = await deps.mediaExtras(screened.file, screened.kind);
    if (extras.preview) {
      const thumbnail = deps.objectUrl(extras.preview);
      update(key, { thumbnail, pageCount: extras.pageCount, objectUrls: [thumbnail] });
    }
    return { kind: "file", screened, extras };
  };

  /**
   * Makes one tile's node, once: asked again while it's being made, the
   * same promise. A tile gone by the time it's made (removed, or its link
   * edited) has its node deleted instead.
   */
  const nodeFor = (key: string, to: Target): Promise<Id<"nodes"> | null> => {
    const existing = tile(key);
    if (!existing) return Promise.resolve(null);
    if (existing.making) return existing.making;
    const making = makeTileNode(existing, to).finally(() => update(key, { making: undefined }));
    update(key, { making });
    return making;
  };

  const makeTileNode = async ({ key, prepared }: Tile, to: Target): Promise<Id<"nodes"> | null> => {
    update(key, { status: "making" });
    let made: Awaited<ReturnType<AttachmentDeps["makeNode"]>>;
    try {
      made = await deps.makeNode(await prepared, to);
    } catch (err) {
      // The tile stays, ready to try again.
      update(key, { status: "ready" });
      throw err;
    }
    if (!tile(key)) {
      void deps.removeNodes([made.nodeId]).catch(() => {});
      return null;
    }
    update(key, { status: "made", nodeId: made.nodeId, ...(made.title && { title: made.title }) });
    return made.nodeId;
  };

  /** Attaches files: screened first, then each is read (and, with a chat, made into a node) on its own. */
  const attach = async (files: File[], target: Target | null) => {
    const { accepted, refused, overflow } = await deps.screen(files.slice(0, MAX_DROPPED));
    if (refused.length) dispatch({ type: "refuse", refused });
    // Counted after screening, with links and anything attached meanwhile, so the limit holds.
    const room = Math.max(0, MAX_DROPPED - state.tiles.length);
    if (overflow || files.length > MAX_DROPPED || accepted.length > room) {
      deps.showError(`A message can have up to ${MAX_DROPPED} files.`);
    }
    for (const screened of accepted.slice(0, room)) {
      const key = crypto.randomUUID();
      const thumbnail = screened.kind === "image" ? deps.objectUrl(screened.file) : undefined;
      // Reading starts with a wait, so the tile is there before it shows anything on it.
      const prepared = prepare(key, screened);
      dispatch({
        type: "add",
        tile: {
          key,
          kind: screened.kind,
          title: screened.title,
          thumbnail,
          status: target ? "making" : "preparing",
          prepared,
          objectUrls: thumbnail ? [thumbnail] : [],
        },
      });
      const done = target ? nodeFor(key, target) : prepared.then(() => update(key, { status: "ready" }));
      void done.catch((err: unknown) => {
        drop(key);
        deps.showError(err, `Couldn't attach ${screened.title}`);
      });
    }
  };

  /** Attaches a link in the message. Without a chat, it's read when the message is sent. */
  const attachLink = (doc: string, url: string, target: Target | null, replacing?: string) => {
    const link = parseLink(url);
    // Past the limit, a link just stays text.
    if (!link || (!replacing && state.tiles.length >= MAX_DROPPED)) return;
    const key = crypto.randomUUID();
    dispatch({
      type: "add",
      replacing,
      tile: {
        key,
        kind: "linkedDoc",
        provider: link.provider,
        title: PROVIDERS[link.provider].noun,
        doc,
        status: target ? "making" : "ready",
        prepared: Promise.resolve({ kind: "link", url }),
        objectUrls: [],
      },
    });
    if (!target) return;
    // Its tile says so until the link's fixed or deleted, which swaps or removes it.
    void nodeFor(key, target).catch(() => update(key, { status: "failed" }));
  };

  /** Brings the tiles in line with the links in the message: a tile for each new one, none for one that's gone. */
  const syncLinks = (message: string, target: Target | null) => {
    stopTimer();
    const links = docLinksIn(message);
    dispatch({ type: "linksAre", docs: new Set(links.keys()) });
    const tiled = new Map(state.tiles.flatMap((t) => (t.doc ? [[t.doc, t.key] as const] : [])));
    const gone = [...tiled].filter(([doc]) => !links.has(doc)).map(([, key]) => key);
    const added = [...links].filter(([doc]) => !tiled.has(doc) && !state.dismissed.has(doc));
    // A link that changed takes its old tile's place, so editing it updates that tile.
    added.forEach(([doc, url], i) => {
      const old = gone[i];
      if (old) release(old);
      attachLink(doc, url, target, old);
    });
    gone.slice(added.length).forEach(detach);
  };

  /** Deletes a tile's node, if it has one. One still being made is deleted once it is, as its tile is gone by then. */
  const release = (key: string) => {
    const nodeId = tile(key)?.nodeId;
    if (nodeId) void deps.removeNodes([nodeId]).catch((err) => deps.showError(err, "Couldn't remove that file"));
  };

  const drop = (key: string) => {
    tile(key)?.objectUrls.forEach(deps.revokeUrl);
    dispatch({ type: "remove", key });
  };

  /** Takes a tile off, deleting its node. */
  const detach = (key: string) => {
    release(key);
    drop(key);
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,

    attach,

    /** The message changed: its links are attached at once if pasted, or once typing pauses. */
    draftChanged: (message: string, pasted: boolean, target: Target | null) => {
      text = message;
      if (pasted) return syncLinks(message, target);
      stopTimer();
      linkTimer = setTimeout(() => syncLinks(message, target), LINK_PAUSE_MS);
    },

    /**
     * Before sending: attaches links typed just before, waits for nodes still
     * being made, and makes those of files waiting for a chat (the New
     * project page, now that it exists). Returns every attached node, in
     * order. A link that won't load is left out, its tile saying why; a file
     * that fails throws, its tile staying so sending again tries it again.
     */
    commit: async (to: Target): Promise<Id<"nodes">[]> => {
      syncLinks(text, to);
      const tiles = state.tiles.filter((t) => t.status !== "failed");
      const ids = await Promise.all(
        tiles.map(
          (t) =>
            t.nodeId ??
            nodeFor(t.key, to).catch((err: unknown) => {
              // A link that won't load is sent as text, its tile saying why; a file that fails stops the send.
              if (!t.doc) throw err;
              update(t.key, { status: "failed" });
              return null;
            }),
        ),
      );
      return ids.filter((id): id is Id<"nodes"> => !!id);
    },

    /** Its ✕: off it comes, and a link's stays in the message as plain text. */
    remove: (key: string) => {
      const doc = tile(key)?.doc;
      if (doc) dispatch({ type: "dismiss", doc });
      detach(key);
    },

    /** After sending: the tiles go, their nodes stay. */
    clear: () => {
      revokeAll();
      stopTimer();
      text = "";
      dispatch({ type: "clear" });
    },

    /** Which node a tile made, to open it. */
    nodeOf: (key: string) => tile(key)?.nodeId,

    clearRefused: () => dispatch({ type: "refuse", refused: [] }),

    /** The composer's gone: lets go of local previews and the link timer. */
    dispose: () => {
      revokeAll();
      stopTimer();
    },
  };
}

export type ComposerAttachments = ReturnType<typeof createComposerAttachments>;
