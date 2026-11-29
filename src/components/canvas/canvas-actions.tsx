"use client";

import { createContext, useContext } from "react";
import type { Id } from "@convex/dataModel";
import type { NodeSize } from "@/components/nodes/meta";

/**
 * What a card can ask the canvas to do. Given through context, so card
 * data stays plain node rows and React Flow only re-renders a card when
 * its node changes.
 */
export type CanvasActions = {
  focus: (nodeId: Id<"nodes">) => void;
  rename: (nodeId: Id<"nodes">, title: string) => void;
  /** Saves a card's new size, and where it is if a top or left edge moved. */
  resize: (nodeId: Id<"nodes">, size: NodeSize, position: { x: number; y: number }) => void;
  /** Deletes nodes; a group goes with its members. */
  remove: (nodeIds: Id<"nodes">[]) => void;
  setLook: (groupId: Id<"nodes">, look: "loose" | "box") => void;
  /** Removes the group, keeping its members. */
  ungroup: (groupId: Id<"nodes">) => void;
  /** Accepts a suggestion without the skipped changes, as one undo step. Rejects if it couldn't. */
  acceptSuggestion: (suggestionId: Id<"suggestions">, skip: number[]) => Promise<void>;
};

const CanvasActionsContext = createContext<CanvasActions | null>(null);

export const CanvasActionsProvider = CanvasActionsContext.Provider;

export function useCanvasActions(): CanvasActions {
  const actions = useContext(CanvasActionsContext);
  if (!actions) throw new Error("useCanvasActions must be used inside the canvas");
  return actions;
}
