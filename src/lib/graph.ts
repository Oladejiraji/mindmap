/*
 * The canvas graph, read in the browser. A connection's `to` reads its
 * `from`, so what a node reads is everything upstream of it.
 */

type Edge<Id extends string> = { _id: string; from: Id; to: Id };

/** The connections that lead into `nodeId`, directly or through other nodes: what it reads, as lines. */
export function upstreamEdges<Id extends string>(edges: readonly Edge<Id>[], nodeId: Id): Set<string> {
  const into = new Map<Id, Edge<Id>[]>();
  for (const edge of edges) into.set(edge.to, [...(into.get(edge.to) ?? []), edge]);
  const found = new Set<string>();
  const seen = new Set<Id>([nodeId]);
  const queue = [nodeId];
  while (queue.length > 0) {
    for (const edge of into.get(queue.shift()!) ?? []) {
      found.add(edge._id);
      if (seen.has(edge.from)) continue;
      seen.add(edge.from);
      queue.push(edge.from);
    }
  }
  return found;
}

type GraphNode<Id extends string> = { _id: Id; groupId?: Id; isGroup: boolean };

/**
 * What `nodeId` reads, nearest first, each node once: the same walk as
 * the backend's (convex/lib/context). A connected group stands for its
 * members, and the walk stops there.
 */
export function upstreamNodes<Id extends string>(
  nodes: readonly GraphNode<Id>[],
  edges: readonly Edge<Id>[],
  nodeId: Id,
): Id[] {
  const byId = new Map(nodes.map((n) => [n._id, n]));
  const into = new Map<Id, Id[]>();
  for (const edge of edges) into.set(edge.to, [...(into.get(edge.to) ?? []), edge.from]);
  const seen = new Set<Id>([nodeId]);
  const found: Id[] = [];
  let frontier = [nodeId];
  while (frontier.length > 0) {
    const next: Id[] = [];
    for (const id of frontier) {
      for (const from of into.get(id) ?? []) {
        const node = byId.get(from);
        if (seen.has(from) || !node) continue;
        seen.add(from);
        if (node.isGroup) {
          for (const member of nodes) {
            if (member.groupId !== from || seen.has(member._id)) continue;
            seen.add(member._id);
            found.push(member._id);
          }
          continue;
        }
        found.push(from);
        next.push(from);
      }
    }
    frontier = next;
  }
  return found;
}
