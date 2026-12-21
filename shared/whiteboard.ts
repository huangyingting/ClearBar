import type { DiagramEdge, DiagramNode, Whiteboard } from './types';

/**
 * The interview whiteboard model. Components sit on a fixed 800×480 board
 * whose coordinates scale with the page, so a board looks the same at every
 * width. Components have a type from a fixed palette, which gives them an icon
 * and a plain name the examiner can read, and a free-text label such as
 * "Redis". Connections are directed and may carry a short label ("async").
 */
export const boardSize = { width: 800, height: 480, nodeWidth: 160, nodeHeight: 56, grid: 8 } as const;
export const boardLimits = { nodes: 30, edges: 60, label: 60, edgeLabel: 40 } as const;

export const componentKinds = [
  'client', 'cdn', 'load-balancer', 'api-gateway', 'service', 'worker', 'database', 'cache', 'queue',
  'object-storage', 'search-index', 'model', 'retriever', 'vector-index', 'tool-executor', 'component',
] as const;
export type ComponentKind = typeof componentKinds[number];
export const componentNames: Record<ComponentKind, string> = {
  client: 'Client', cdn: 'CDN', 'load-balancer': 'Load balancer', 'api-gateway': 'API gateway', service: 'Service',
  worker: 'Worker', database: 'Database', cache: 'Cache', queue: 'Queue', 'object-storage': 'Object storage',
  'search-index': 'Search index', model: 'Model', retriever: 'Retriever', 'vector-index': 'Vector index',
  'tool-executor': 'Tool executor', component: 'Component',
};
export const connectionSuggestions = ['HTTPS', 'gRPC', 'WebSocket', 'async', 'publishes', 'consumes', 'reads', 'writes', 'replicates', 'cache miss', 'fan-out', 'batch'];

export const emptyBoard = (): Whiteboard => ({ nodes: [], edges: [] });

/** Keeps a component on the board, snapped to the grid. */
export function clampPosition(x: number, y: number) {
  const snap = (value: number, max: number) => Math.min(max, Math.max(0, Math.round(value / boardSize.grid) * boardSize.grid));
  return { x: snap(x, boardSize.width - boardSize.nodeWidth), y: snap(y, boardSize.height - boardSize.nodeHeight) };
}

/** The first grid slot, left to right and top to bottom, that no component overlaps. */
export function freeSlot(nodes: DiagramNode[]) {
  const columnGap = 56, rowGap = 72, margin = 24;
  for (let y = margin; y + boardSize.nodeHeight <= boardSize.height; y += boardSize.nodeHeight + rowGap) {
    for (let x = margin; x + boardSize.nodeWidth <= boardSize.width; x += boardSize.nodeWidth + columnGap) {
      if (!nodes.some(node => Math.abs(node.x - x) < boardSize.nodeWidth + 8 && Math.abs(node.y - y) < boardSize.nodeHeight + 8)) return clampPosition(x, y);
    }
  }
  const offset = (nodes.length % 10) * 16;
  return clampPosition(margin + offset, margin + offset);
}

/** Why a board is inconsistent, or null. Shared by the server schemas and the editor. */
export function boardIssue(nodes: DiagramNode[], edges: DiagramEdge[]) {
  const ids = new Set(nodes.map(node => node.id));
  if (ids.size !== nodes.length) return 'Whiteboard component IDs must be unique.';
  const pairs = new Set<string>();
  for (const edge of edges) {
    if (edge.from === edge.to || !ids.has(edge.from) || !ids.has(edge.to)) return 'Whiteboard connections must join two distinct existing components.';
    const pair = `${edge.from}\u0000${edge.to}`;
    if (pairs.has(pair)) return 'Each whiteboard connection may appear once.';
    pairs.add(pair);
  }
  return null;
}

/** A new connection, or null when it would be a loop, a duplicate or over the limit. */
export function connect(board: Whiteboard, from: string, to: string): Whiteboard | null {
  if (from === to || board.edges.length >= boardLimits.edges || board.edges.some(edge => edge.from === from && edge.to === to)) return null;
  if (!board.nodes.some(node => node.id === from) || !board.nodes.some(node => node.id === to)) return null;
  return { ...board, edges: [...board.edges, { from, to }] };
}

export function removeComponent(board: Whiteboard, id: string): Whiteboard {
  return { nodes: board.nodes.filter(node => node.id !== id), edges: board.edges.filter(edge => edge.from !== id && edge.to !== id) };
}

/** How a component reads in text: its label, with its type when the label does not already say it. */
export function componentText(node: Pick<DiagramNode, 'kind' | 'label'>) {
  const name = componentNames[node.kind];
  return node.label.toLowerCase() === name.toLowerCase() ? node.label : `${node.label} (${name.toLowerCase()})`;
}
