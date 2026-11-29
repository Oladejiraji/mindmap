/*
 * How big each type's card starts on the canvas, until it's resized. Used
 * by the canvas (through src/components/nodes/meta) and by the backend to
 * place the nodes a suggestion adds, so both agree on where things go.
 * Plain data: safe to import anywhere.
 */

export type NodeSize = { width: number; height: number };

export const DEFAULT_SIZES = {
  chat: { width: 360, height: 460 },
  document: { width: 360, height: 320 },
  group: { width: 200, height: 44 },
} as const satisfies Record<string, NodeSize>;
