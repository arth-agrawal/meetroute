export type SearchEdge = readonly [from: number, to: number, weight: number];

export function shortestPathSearch(edges: readonly SearchEdge[], nodeCount: number, start: number, goal: number) {
  const costs = Array<number>(nodeCount).fill(Infinity);
  const parents = Array<number>(nodeCount).fill(-1);
  const settled = new Set<number>();
  costs[start] = 0;

  while (settled.size < nodeCount) {
    let next = -1;
    for (let node = 0; node < nodeCount; node++) {
      if (!settled.has(node) && costs[node] < (next < 0 ? Infinity : costs[next])) next = node;
    }
    if (next < 0) break;
    settled.add(next);
    if (next === goal) break;
    for (const [from, to, weight] of edges) {
      const neighbor = from === next ? to : to === next ? from : -1;
      if (neighbor >= 0 && !settled.has(neighbor) && costs[next] + weight < costs[neighbor]) {
        costs[neighbor] = costs[next] + weight;
        parents[neighbor] = next;
      }
    }
  }

  const path: number[] = [];
  if (settled.has(goal)) {
    for (let node = goal; node >= 0; node = parents[node]) path.unshift(node);
  }
  return { visited: [...settled], path, cost: costs[goal] };
}
