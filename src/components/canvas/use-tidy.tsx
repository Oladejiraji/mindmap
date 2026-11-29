"use client";

import { useCallback, type Dispatch, type SetStateAction } from "react";
import { useReactFlow, type XYPosition } from "@xyflow/react";
import { useReducedMotion } from "motion/react";
import { toast } from "sonner";
import type { Doc, Id } from "@convex/dataModel";
import { Button } from "@/components/ui/button";
import { tidyLayout } from "@/lib/tidy";
import type { CanvasEdits } from "./use-canvas-edits";
import type { CanvasNode } from "./use-flow-nodes";

/** How long Tidy up takes to move the nodes (ms). */
const TIDY_DURATION = 300;

/**
 * Tidy up (L): lays the canvas out left to right along its connections,
 * from the cards' measured sizes. The nodes glide there, every position is
 * saved as one step, and the toast's Undo (or ⌘Z) puts them back.
 */
export function useTidy({
  edges,
  setFlowNodes,
  edits,
  zoomToFit,
}: {
  edges: Doc<"edges">[] | undefined;
  setFlowNodes: Dispatch<SetStateAction<CanvasNode[]>>;
  edits: CanvasEdits;
  zoomToFit: () => void;
}) {
  const { getNodes } = useReactFlow<CanvasNode>();
  const reduceMotion = useReducedMotion();

  /** Glides the nodes to `targets` (instantly with reduced motion), then fits the view. */
  const glide = useCallback(
    (targets: Map<string, XYPosition>) => {
      const from = new Map(getNodes().map((n) => [n.id, n.position]));
      const at = (k: number) =>
        setFlowNodes((nodes) =>
          nodes.map((n) => {
            const a = from.get(n.id);
            const b = targets.get(n.id);
            return a && b ? { ...n, position: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k } } : n;
          }),
        );
      if (reduceMotion) {
        at(1);
        requestAnimationFrame(zoomToFit);
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / TIDY_DURATION);
        at(1 - (1 - t) ** 3);
        if (t < 1) requestAnimationFrame(step);
        else zoomToFit();
      };
      requestAnimationFrame(step);
    },
    [getNodes, setFlowNodes, zoomToFit, reduceMotion],
  );

  return useCallback(() => {
    // Not the ghosts of a waiting suggestion: they're placed already, and not saved.
    const onScreen = getNodes().filter((n) => n.type === "card" || n.type === "group");
    if (onScreen.length === 0) return;
    const laidOut = tidyLayout(
      onScreen.map((n) => ({
        id: n.id,
        ...n.position,
        width: n.measured?.width ?? n.width ?? 0,
        height: n.measured?.height ?? n.height ?? 0,
        groupId: n.data.node.groupId,
        isGroup: n.type === "group",
      })),
      edges ?? [],
    );
    const moves = onScreen.flatMap((n) => {
      const to = laidOut.get(n.id);
      return to ? [{ nodeId: n.id as Id<"nodes">, from: n.data.node.position, to }] : [];
    });
    glide(laidOut);
    void edits.move(moves, "tidy up");
    const id = toast("Tidied up", {
      action: (
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => {
            void edits.undo();
            toast.dismiss(id);
          }}
        >
          Undo
        </Button>
      ),
    });
  }, [getNodes, edges, glide, edits]);
}
