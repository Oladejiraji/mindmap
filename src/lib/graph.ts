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
