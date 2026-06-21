import dagre from 'dagre';
import { MarkerType, Position, type Node, type Edge } from 'reactflow';
import type { RelationshipTuple } from './tupleHelper';

// Data carried on each entity node in the tuple graph.
export interface TupleNodeData {
  label: string; // display label, e.g. "user:anna"
  fullId: string; // canonical entity id, e.g. "user:anna" (userset stripped)
  entityType: string; // type prefix, e.g. "user"
  color: string; // color assigned to the entity type
  dimmed?: boolean; // faded out when another node is selected
  highlighted?: boolean; // part of the reachable subgraph of the selected node
  isSelected?: boolean; // the node the user clicked
}

// Data carried on each relationship edge.
export interface TupleEdgeData {
  relation: string; // relation from the tuple, e.g. "member"
  userset?: string; // userset relation if the source user was "type:id#relation"
  checkResult?: 'allowed' | 'denied'; // set after Verify-with-check
}

// Stable palette, assigned to entity types in sorted order so colors don't
// jump around between renders.
const PALETTE = [
  '#2684ff', '#4caf50', '#ff9800', '#9c27b0', '#e91e63',
  '#00bcd4', '#795548', '#607d8b', '#f44336', '#3f51b5',
];

const NODE_W = 180;
const NODE_H = 52;

/**
 * Split a tuple user/object string into its parts.
 * Handles "type:id", "type:*" and userset "type:id#relation".
 */
export function parseEntity(raw: string): { base: string; userset?: string; entityType: string } {
  const hashIdx = raw.indexOf('#');
  const base = hashIdx === -1 ? raw : raw.slice(0, hashIdx);
  const userset = hashIdx === -1 ? undefined : raw.slice(hashIdx + 1);
  const entityType = base.split(':')[0] || base;
  return { base, userset, entityType };
}

/**
 * Build an entity graph from relationship tuples.
 * Nodes = distinct entities (users + objects). Edges = one per tuple,
 * directed user -> object, labeled with the relation.
 */
export function buildTupleGraph(tuples: RelationshipTuple[]): {
  nodes: Node<TupleNodeData>[];
  edges: Edge<TupleEdgeData>[];
  typeColors: Record<string, string>;
} {
  const nodeMap = new Map<string, Node<TupleNodeData>>();
  const edges: Edge<TupleEdgeData>[] = [];

  // Collect all entity types up front for stable color assignment.
  const types = new Set<string>();
  for (const t of tuples) {
    types.add(parseEntity(t.user).entityType);
    types.add(parseEntity(t.object).entityType);
  }
  const typeColors: Record<string, string> = {};
  Array.from(types).sort().forEach((ty, i) => {
    typeColors[ty] = PALETTE[i % PALETTE.length];
  });

  const ensureNode = (raw: string): string => {
    const { base, entityType } = parseEntity(raw);
    if (!nodeMap.has(base)) {
      nodeMap.set(base, {
        id: base,
        type: 'tupleNode',
        position: { x: 0, y: 0 },
        data: {
          label: base,
          fullId: base,
          entityType,
          color: typeColors[entityType],
        },
      });
    }
    return base;
  };

  for (const t of tuples) {
    const { userset } = parseEntity(t.user);
    const sourceId = ensureNode(t.user);
    const targetId = ensureNode(t.object);
    edges.push({
      id: `${t.user}#${t.relation}->${t.object}`,
      source: sourceId,
      target: targetId,
      label: userset ? `${t.relation} (via ${userset})` : t.relation,
      type: 'smoothstep',
      data: { relation: t.relation, userset },
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
    });
  }

  return { nodes: Array.from(nodeMap.values()), edges, typeColors };
}

/**
 * Auto-layout the graph with dagre. LR (default) places subjects on the left,
 * objects flowing right. Returns nodes with computed positions + handle sides.
 */
export function layoutWithDagre(
  nodes: Node<TupleNodeData>[],
  edges: Edge<TupleEdgeData>[],
  direction: 'LR' | 'TB' = 'LR'
): Node<TupleNodeData>[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: direction, nodesep: 40, ranksep: 90 });

  nodes.forEach((n) => g.setNode(n.id, { width: NODE_W, height: NODE_H }));
  edges.forEach((e) => g.setEdge(e.source, e.target));

  dagre.layout(g);

  const isHorizontal = direction === 'LR';
  return nodes.map((n) => {
    const pos = g.node(n.id);
    return {
      ...n,
      sourcePosition: isHorizontal ? Position.Right : Position.Bottom,
      targetPosition: isHorizontal ? Position.Left : Position.Top,
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
    };
  });
}

/**
 * BFS over tuple edges from a starting node.
 * downstream = follow user -> object (what the subject can reach).
 * upstream = follow object -> user (who can reach the object).
 * Returns the set of reachable node ids and traversed edge ids (start included).
 */
export function getReachable(
  startId: string,
  edges: Edge<TupleEdgeData>[],
  direction: 'downstream' | 'upstream'
): { nodeIds: Set<string>; edgeIds: Set<string> } {
  const nodeIds = new Set<string>([startId]);
  const edgeIds = new Set<string>();
  const queue: string[] = [startId];

  while (queue.length) {
    const cur = queue.shift() as string;
    for (const e of edges) {
      if (direction === 'downstream' && e.source === cur) {
        edgeIds.add(e.id);
        if (!nodeIds.has(e.target)) {
          nodeIds.add(e.target);
          queue.push(e.target);
        }
      } else if (direction === 'upstream' && e.target === cur) {
        edgeIds.add(e.id);
        if (!nodeIds.has(e.source)) {
          nodeIds.add(e.source);
          queue.push(e.source);
        }
      }
    }
  }

  return { nodeIds, edgeIds };
}
