"use client";

import { useMemo, useState } from "react";
import { useAction, useMutation } from "convex/react";
import { toast } from "sonner";
import type { Id } from "@convex/dataModel";
import { api } from "@convex/api";
import { Button } from "@/components/ui/button";
import { handleError } from "@/lib/handle-error";
import { UndoStack } from "@/lib/undo-stack";
import { uploadToStorage } from "@/lib/upload";

/*
 * Every change made on the canvas, each recorded so ⌘Z undoes it and ⇧⌘Z
 * does it again. Deleting only marks rows, so undoing a delete brings the
 * same nodes back, connections and all. Each edit reports its own errors;
 * callers don't need to catch.
 */

type NodeId = Id<"nodes">;
type EdgeId = Id<"edges">;
type Position = { x: number; y: number };
type Size = { width: number; height: number };
/** Where a node was and where it went. */
export type Move = { nodeId: NodeId; from: Position; to: Position };

export function useCanvasEdits(projectId: Id<"projects">) {
  // One stack per canvas, for as long as it's open.
  const [stack] = useState(() => new UndoStack());
  const createNode = useMutation(api.nodes.create);
  const importNodes = useMutation(api.nodes.importDocuments);
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const addFileNodes = useMutation(api.files.addFiles);
  const addLinked = useAction(api.linkedDocs.add);
  const moveNodes = useMutation(api.nodes.move);
  const resizeNode = useMutation(api.nodes.resize);
  const removeNodes = useMutation(api.nodes.remove);
  const restoreNodes = useMutation(api.nodes.restore);
  const connectNodes = useMutation(api.edges.connect);
  const disconnect = useMutation(api.edges.disconnect);
  const restoreEdge = useMutation(api.edges.restore);
  const createGroup = useMutation(api.groups.create);
  const ungroupNodes = useMutation(api.groups.ungroup);
  const regroup = useMutation(api.groups.regroup);
  const moveGroup = useMutation(api.groups.move);
  const setLook = useMutation(api.groups.setLook);
  const acceptSuggestion = useMutation(api.suggestions.accept);
  const saveDocument = useMutation(api.documents.save);

  return useMemo(() => {
    const failed = (what: string) => (err: unknown) => {
      handleError(err, `Couldn't ${what}`);
      return undefined;
    };
    // Whether it saved; a failure is reported, and nothing's recorded for it.
    const succeeded = (saving: Promise<unknown>, what: string) =>
      saving.then(
        () => true,
        (err: unknown) => {
          handleError(err, `Couldn't ${what}`);
          return false;
        },
      );
    const place = (moves: Move[], to: "from" | "to") =>
      moveNodes({ moves: moves.map((m) => ({ nodeId: m.nodeId, position: m[to] })) });

    return {
      undo: () => stack.undo().catch(failed("undo that")),
      redo: () => stack.redo().catch(failed("redo that")),

      addNode: async (args: { type: "chat" | "document"; position: Position; connectFrom?: NodeId }) => {
        const nodeId = await createNode({ projectId, ...args }).catch(failed("add a node"));
        if (!nodeId) return;
        stack.push({
          label: "add a node",
          undo: () => removeNodes({ nodeIds: [nodeId] }),
          redo: () => restoreNodes({ nodeIds: [nodeId] }),
        });
        return nodeId;
      },

      /** Adds a document for each dropped markdown file; one undo step for them all. */
      importDocuments: async (documents: { title: string; content: string; position: Position }[]) => {
        const nodeIds = await importNodes({ projectId, documents }).catch(failed("add those files"));
        if (!nodeIds?.length) return;
        stack.push({
          label: "add those files",
          undo: () => removeNodes({ nodeIds }),
          redo: () => restoreNodes({ nodeIds }),
        });
        return nodeIds;
      },

      /**
       * Uploads images and PDFs straight to storage, then makes a node for
       * each; one undo step for them all. A toast shows while they upload.
       */
      addFiles: async (
        files: { file: File; title: string; position: Position; size?: Size; preview?: Blob; pageCount?: number }[],
      ) => {
        if (files.length === 0) return;
        const uploading = toast.loading(files.length === 1 ? `Uploading ${files[0].title}…` : `Uploading ${files.length} files…`);
        const upload = (blob: Blob) => uploadToStorage(() => generateUploadUrl(), blob);
        try {
          const uploaded = await Promise.all(
            files.map(async ({ file, title, position, size, preview, pageCount }) => {
              const [storageId, previewStorageId] = await Promise.all([upload(file), preview && upload(preview)]);
              return {
                storageId,
                title,
                position,
                ...(size && { size }),
                ...(previewStorageId && { previewStorageId }),
                ...(pageCount !== undefined && { pageCount }),
              };
            }),
          );
          const result = await addFileNodes({ projectId, files: uploaded });
          // Refused: the backend has already deleted the uploads.
          if ("error" in result) throw new Error(result.error);
          const { nodeIds } = result;
          stack.push({
            label: "add those files",
            undo: () => removeNodes({ nodeIds }),
            redo: () => restoreNodes({ nodeIds }),
          });
          return nodeIds;
        } catch (err) {
          handleError(err, "Couldn't add those files");
          return undefined;
        } finally {
          toast.dismiss(uploading);
        }
      },

      /** Adds a linked doc from a pasted link (a Google Doc…), once it's been read. A toast shows meanwhile. */
      addLinkedDoc: async (url: string, position: Position) => {
        const reading = toast.loading("Reading the doc…");
        try {
          const { nodeId } = await addLinked({ projectId, url, position });
          stack.push({
            label: "add that doc",
            undo: () => removeNodes({ nodeIds: [nodeId] }),
            redo: () => restoreNodes({ nodeIds: [nodeId] }),
          });
          return nodeId;
        } catch (err) {
          handleError(err, "Couldn't add that doc");
          return undefined;
        } finally {
          toast.dismiss(reading);
        }
      },

      /** Deletes nodes (a group with its members) and connections, with a Restore toast. */
      remove: async (nodeIds: NodeId[], edgeIds: EdgeId[] = []) => {
        const deleted = nodeIds.length > 0 ? await removeNodes({ nodeIds }).catch(failed("delete that")) : [];
        if (!deleted) return;
        for (const edgeId of edgeIds) await disconnect({ edgeId }).catch(() => {});
        const restore = async () => {
          if (deleted.length > 0) await restoreNodes({ nodeIds: deleted });
          for (const edgeId of edgeIds) await restoreEdge({ edgeId });
        };
        stack.push({
          label: "delete that",
          undo: restore,
          redo: async () => {
            if (deleted.length > 0) await removeNodes({ nodeIds: deleted });
            for (const edgeId of edgeIds) await disconnect({ edgeId });
          },
        });
        const count = deleted.length || edgeIds.length;
        const what = deleted.length ? (count === 1 ? "node" : "nodes") : count === 1 ? "connection" : "connections";
        const id = toast(`Deleted ${count} ${what}`, {
          action: (
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => {
                restore().catch(failed("restore that"));
                toast.dismiss(id);
              }}
            >
              Restore
            </Button>
          ),
        });
      },

      move: async (moves: Move[], label = "move that") => {
        if (moves.length === 0) return;
        if (!(await succeeded(place(moves, "to"), label))) return;
        stack.push({ label, undo: () => place(moves, "from"), redo: () => place(moves, "to") });
      },

      moveGroup: async (groupId: NodeId, delta: Position) => {
        if (delta.x === 0 && delta.y === 0) return;
        if (!(await succeeded(moveGroup({ groupId, delta }), "move the group"))) return;
        stack.push({
          label: "move the group",
          undo: () => moveGroup({ groupId, delta: { x: -delta.x, y: -delta.y } }),
          redo: () => moveGroup({ groupId, delta }),
        });
      },

      resize: async (nodeId: NodeId, from: { size: Size | null; position: Position }, to: { size: Size; position: Position }) => {
        if (!(await succeeded(resizeNode({ nodeId, ...to }), "resize that"))) return;
        stack.push({
          label: "resize that",
          undo: () => resizeNode({ nodeId, ...from }),
          redo: () => resizeNode({ nodeId, ...to }),
        });
      },

      connect: async (from: NodeId, to: NodeId) => {
        const edgeId = await connectNodes({ from, to }).catch(failed("connect those"));
        if (!edgeId) return;
        stack.push({
          label: "connect those",
          undo: () => disconnect({ edgeId }),
          redo: () => restoreEdge({ edgeId }),
        });
      },

      group: async (nodeIds: NodeId[]) => {
        const groupId = await createGroup({ nodeIds }).catch(failed("group those"));
        if (!groupId) return;
        stack.push({
          label: "group those",
          undo: () => ungroupNodes({ groupId }),
          redo: () => regroup({ groupId, nodeIds }),
        });
      },

      ungroup: async (groupId: NodeId) => {
        const members = await ungroupNodes({ groupId }).catch(failed("ungroup"));
        if (!members) return;
        stack.push({
          label: "ungroup",
          undo: () => regroup({ groupId, nodeIds: members }),
          redo: () => ungroupNodes({ groupId }),
        });
      },

      /**
       * Accepts a suggestion's kept changes. Undo takes them back: the new
       * nodes and connections go, edited documents return to how they were.
       * Throws if it couldn't be accepted, so the card can say why.
       */
      acceptSuggestion: async (suggestionId: Id<"suggestions">, skip: number[]) => {
        const accepted = await acceptSuggestion({ suggestionId, skip });
        stack.push({
          label: "accept that",
          undo: async () => {
            if (accepted.created.length > 0) await removeNodes({ nodeIds: accepted.created });
            for (const edgeId of accepted.edges) await disconnect({ edgeId });
            for (const doc of accepted.documents) await saveDocument({ nodeId: doc.nodeId, content: doc.before });
          },
          redo: async () => {
            if (accepted.created.length > 0) await restoreNodes({ nodeIds: accepted.created });
            for (const edgeId of accepted.edges) await restoreEdge({ edgeId });
            for (const doc of accepted.documents) await saveDocument({ nodeId: doc.nodeId, content: doc.after });
          },
        });
      },

      setLook: async (groupId: NodeId, from: "loose" | "box" | "stack", to: "loose" | "box" | "stack") => {
        if (!(await succeeded(setLook({ groupId, look: to }), "change the group"))) return;
        stack.push({
          label: "change the group",
          undo: () => setLook({ groupId, look: from }),
          redo: () => setLook({ groupId, look: to }),
        });
      },
    };
  }, [
    stack,
    projectId,
    createNode,
    importNodes,
    generateUploadUrl,
    addFileNodes,
    addLinked,
    moveNodes,
    resizeNode,
    removeNodes,
    restoreNodes,
    connectNodes,
    disconnect,
    restoreEdge,
    createGroup,
    ungroupNodes,
    regroup,
    moveGroup,
    setLook,
    acceptSuggestion,
    saveDocument,
  ]);
}

export type CanvasEdits = ReturnType<typeof useCanvasEdits>;
