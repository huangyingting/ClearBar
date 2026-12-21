import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Whiteboard } from '../shared/types';
import { boardIssue, boardLimits, boardSize, clampPosition, componentText, connect, freeSlot, removeComponent } from '../shared/whiteboard';
import { whiteboardSchema } from '../server/whiteboard-schema';

const board: Whiteboard = {
  nodes: [{ id: 'a', kind: 'api-gateway', label: 'API gateway', x: 24, y: 24 }, { id: 'b', kind: 'cache', label: 'Redis', x: 232, y: 24 }],
  edges: [],
};

test('components stay on the board, snap to the grid, and new ones take the next free slot', () => {
  assert.deepEqual(clampPosition(-40, 9999), { x: 0, y: boardSize.height - boardSize.nodeHeight });
  assert.deepEqual(clampPosition(13, 21), { x: 16, y: 24 });
  const slot = freeSlot(board.nodes);
  assert.ok(board.nodes.every(node => Math.abs(node.x - slot.x) >= boardSize.nodeWidth || Math.abs(node.y - slot.y) >= boardSize.nodeHeight));
  assert.deepEqual(freeSlot([]), { x: 24, y: 24 });
});

test('connections join two distinct existing components once, and removing a component removes its connections', () => {
  const connected = connect(board, 'a', 'b')!;
  assert.deepEqual(connected.edges, [{ from: 'a', to: 'b' }]);
  assert.equal(connect(connected, 'a', 'b'), null);
  assert.equal(connect(board, 'a', 'a'), null);
  assert.equal(connect(board, 'a', 'missing'), null);
  assert.ok(connect(connected, 'b', 'a'), 'the reverse direction is a different connection');
  assert.deepEqual(removeComponent(connected, 'b'), { nodes: [board.nodes[0]], edges: [] });
  const full = { ...board, edges: Array.from({ length: boardLimits.edges }, (_, i) => ({ from: 'a', to: `n${i}` })) };
  assert.equal(connect(full, 'b', 'a'), null);
});

test('component text names the type only when the label does not', () => {
  assert.equal(componentText(board.nodes[0]), 'API gateway');
  assert.equal(componentText(board.nodes[1]), 'Redis (cache)');
});

test('the server accepts a consistent board and rejects loops, duplicates, dangling edges, unknown types and off-board positions', () => {
  const valid = { ...board, edges: [{ from: 'a', to: 'b', label: 'reads' }] };
  assert.deepEqual(whiteboardSchema.parse(valid), valid);
  for (const edges of [[{ from: 'a', to: 'a' }], [{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }], [{ from: 'a', to: 'missing' }]]) {
    assert.equal(whiteboardSchema.safeParse({ ...board, edges }).success, false);
    assert.ok(boardIssue(board.nodes, edges));
  }
  assert.equal(whiteboardSchema.safeParse({ ...board, nodes: [...board.nodes, { ...board.nodes[0] }] }).success, false);
  assert.equal(whiteboardSchema.safeParse({ ...board, nodes: [{ ...board.nodes[0], kind: 'mainframe' }] }).success, false);
  assert.equal(whiteboardSchema.safeParse({ ...board, nodes: [{ ...board.nodes[0], x: boardSize.width }] }).success, false);
  assert.equal(whiteboardSchema.safeParse({ ...board, edges: [{ from: 'a', to: 'b', label: 'x'.repeat(boardLimits.edgeLabel + 1) }] }).success, false);
  assert.equal(whiteboardSchema.safeParse({ ...board, edges: [['a', 'b']] }).success, false);
});
