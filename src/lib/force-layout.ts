/**
 * Minimal force-directed graph layout engine.
 * O(n²) repulsion — fine for n < 200 nodes.
 */

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  fixed?: boolean;
  group?: string; // project grouping key
}

export interface LayoutEdge {
  source: string;
  target: string;
}

export interface LayoutConfig {
  repulsion: number;    // repulsion constant
  attraction: number;   // spring constant for edges
  gravity: number;      // pull toward center
  damping: number;      // velocity damping per tick
  maxVelocity: number;  // velocity cap
  width: number;
  height: number;
}

const DEFAULT_CONFIG: LayoutConfig = {
  repulsion: 8000,
  attraction: 0.004,
  gravity: 0.02,
  damping: 0.85,
  maxVelocity: 12,
  width: 800,
  height: 600,
};

/** Run a single tick of the force simulation. Returns total kinetic energy. */
export function forceTick(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  config: LayoutConfig = DEFAULT_CONFIG,
): number {
  const { repulsion, attraction, gravity, damping, maxVelocity, width, height } = config;
  const cx = width / 2;
  const cy = height / 2;

  // Build index for edge lookup
  const nodeMap = new Map<string, LayoutNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  // Repulsion (Coulomb's law)
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; dist = 1; }
      const force = repulsion / (dist * dist);
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      if (!a.fixed) { a.vx += fx; a.vy += fy; }
      if (!b.fixed) { b.vx -= fx; b.vy -= fy; }
    }
  }

  // Group cohesion — same group attracts gently
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (!a.group || a.group !== b.group) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 1) continue;
      const force = dist * 0.001;
      if (!a.fixed) { a.vx += dx * force; a.vy += dy * force; }
      if (!b.fixed) { b.vx -= dx * force; b.vy -= dy * force; }
    }
  }

  // Attraction along edges (Hooke's law)
  for (const edge of edges) {
    const a = nodeMap.get(edge.source);
    const b = nodeMap.get(edge.target);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1) continue;
    const force = dist * attraction;
    const fx = dx * force;
    const fy = dy * force;
    if (!a.fixed) { a.vx += fx; a.vy += fy; }
    if (!b.fixed) { b.vx -= fx; b.vy -= fy; }
  }

  // Gravity toward center
  for (const n of nodes) {
    if (n.fixed) continue;
    n.vx += (cx - n.x) * gravity;
    n.vy += (cy - n.y) * gravity;
  }

  // Integrate + damp
  let energy = 0;
  for (const n of nodes) {
    if (n.fixed) continue;
    n.vx *= damping;
    n.vy *= damping;
    // Clamp velocity
    const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
    if (speed > maxVelocity) {
      n.vx = (n.vx / speed) * maxVelocity;
      n.vy = (n.vy / speed) * maxVelocity;
    }
    n.x += n.vx;
    n.y += n.vy;
    energy += n.vx * n.vx + n.vy * n.vy;
  }

  return energy;
}

/** BFS tree layout: root at top, children below. Returns positioned nodes. */
export function staticLayout(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  width: number,
  height: number,
): void {
  const childrenOf = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of edges) {
    const arr = childrenOf.get(e.source) ?? [];
    arr.push(e.target);
    childrenOf.set(e.source, arr);
    hasParent.add(e.target);
  }
  const roots = nodes.filter(n => !hasParent.has(n.id));
  if (roots.length === 0 && nodes.length > 0) roots.push(nodes[0]);

  // BFS to assign layers
  const layer = new Map<string, number>();
  const queue: string[] = [];
  for (const r of roots) { layer.set(r.id, 0); queue.push(r.id); }
  while (queue.length) {
    const id = queue.shift()!;
    const d = layer.get(id)!;
    for (const ch of (childrenOf.get(id) ?? [])) {
      if (!layer.has(ch)) { layer.set(ch, d + 1); queue.push(ch); }
    }
  }
  // Assign unvisited nodes
  for (const n of nodes) {
    if (!layer.has(n.id)) layer.set(n.id, 0);
  }

  const maxLayer = Math.max(0, ...layer.values());
  const layerNodes = new Map<number, string[]>();
  for (const [id, l] of layer) {
    const arr = layerNodes.get(l) ?? [];
    arr.push(id);
    layerNodes.set(l, arr);
  }

  const nodeMap = new Map<string, LayoutNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const vSpacing = maxLayer > 0 ? (height - 80) / maxLayer : 0;
  for (const [l, ids] of layerNodes) {
    const hSpacing = width / (ids.length + 1);
    ids.forEach((id, i) => {
      const n = nodeMap.get(id)!;
      n.x = hSpacing * (i + 1);
      n.y = 40 + l * vSpacing;
      n.vx = 0;
      n.vy = 0;
    });
  }
}
