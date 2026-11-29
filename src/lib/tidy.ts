import dagre from "@dagrejs/dagre";

/*
 * Tidy up: the canvas laid out left to right, following connections, so
 * each node sits right of what it reads. A group's members are kept
 * together (a dagre cluster), and a connection from a group counts as
 * coming from its members. The layout keeps the canvas's top-left corner
 * where it is, so nothing jumps off screen.
 */

export type TidyBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The group it's in, if any. */
  groupId?: string;
  isGroup: boolean;
};

type Position = { x: number; y: number };

/** Space between nodes in a column, and between columns. */
const GAP_Y = 40;
const GAP_X = 120;
/** Space between a loose group's card and its members. */
const GROUP_CARD_GAP = 16;

export function tidyLayout(boxes: readonly TidyBox[], edges: readonly { from: string; to: string }[]): Map<string, Position> {
  const cards = boxes.filter((b) => !b.isGroup);
  const groups = new Map(boxes.filter((b) => b.isGroup).map((b) => [b.id, b]));
  if (cards.length === 0) return new Map();

  const g = new dagre.graphlib.Graph({ compound: true });
  g.setGraph({ rankdir: "LR", nodesep: GAP_Y, ranksep: GAP_X });
  g.setDefaultEdgeLabel(() => ({}));
  for (const card of cards) g.setNode(card.id, { width: card.width, height: card.height });
  for (const group of groups.values()) g.setNode(group.id, {});
  for (const card of cards) {
    if (card.groupId && groups.has(card.groupId)) g.setParent(card.id, card.groupId);
  }
  // A group can't be an end of a dagre edge: its members stand in for it.
  const membersOf = (id: string) => (groups.has(id) ? cards.filter((c) => c.groupId === id).map((c) => c.id) : [id]);
  for (const edge of edges) {
    for (const from of membersOf(edge.from)) {
      for (const to of membersOf(edge.to)) if (from !== to) g.setEdge(from, to);
    }
  }
  dagre.layout(g);

  // dagre gives centres; the canvas stores top-left corners.
  const laid = new Map<string, Position>();
  for (const card of cards) {
    const { x, y } = g.node(card.id);
    laid.set(card.id, { x: x - card.width / 2, y: y - card.height / 2 });
  }

  // Keep the top-left of everything where it was.
  const minOf = (points: Position[]) => ({
    x: Math.min(...points.map((p) => p.x)),
    y: Math.min(...points.map((p) => p.y)),
  });
  const before = minOf(cards);
  const after = minOf([...laid.values()]);
  const shift = { x: before.x - after.x, y: before.y - after.y };
  const result = new Map([...laid].map(([id, p]) => [id, { x: p.x + shift.x, y: p.y + shift.y }]));

  // A group's own card sits just above its members.
  for (const group of groups.values()) {
    const members = cards.filter((c) => c.groupId === group.id).map((c) => result.get(c.id)!);
    if (members.length === 0) continue;
    const corner = minOf(members);
    result.set(group.id, { x: corner.x, y: corner.y - group.height - GROUP_CARD_GAP });
  }
  return result;
}
