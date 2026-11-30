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
  // An image's card is sized to the picture when it's added; this is the fallback.
  image: { width: 320, height: 260 },
  pdf: { width: 280, height: 150 },
  // Page-shaped: the card shows the doc's first page.
  linkedDoc: { width: 240, height: 360 },
} as const satisfies Record<string, NodeSize>;
