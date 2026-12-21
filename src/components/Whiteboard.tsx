import {
  ArrowLeftRight, Box, Boxes, Brain, Cable, Cog, Database, Download, FileSearch, Globe, HardDrive, Layers, Monitor,
  Network, Redo2, Router, Search, Server, Trash2, Undo2, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { whiteboardText } from '../../shared/assessment';
import type { DiagramEdge, DiagramNode, Whiteboard as Board } from '../../shared/types';
import {
  boardLimits, boardSize, clampPosition, componentKinds, componentNames, componentText, connect, connectionSuggestions,
  freeSlot, removeComponent, type ComponentKind,
} from '../../shared/whiteboard';
import { download } from '../download';
import { Select } from './Select';

const icons: Record<ComponentKind, LucideIcon> = {
  client: Monitor, cdn: Globe, 'load-balancer': Network, 'api-gateway': Router, service: Server, worker: Cog,
  database: Database, cache: Zap, queue: Layers, 'object-storage': HardDrive, 'search-index': Search, model: Brain,
  retriever: FileSearch, 'vector-index': Boxes, 'tool-executor': Wrench, component: Box,
};
const { width, height, nodeWidth, nodeHeight } = boardSize;
const historyLimit = 50;

type Point = { x: number; y: number };
type Selection = { type: 'node'; id: string } | { type: 'edge'; from: string; to: string } | null;
/** The pointer gesture in progress; kept in a ref so pointer moves do not wait for a render. */
type Gesture =
  | { type: 'move'; id: string; offset: Point; start: Point; moved: boolean }
  | { type: 'connect'; from: string; start: Point; moved: boolean }
  | { type: 'place'; kind: ComponentKind; start: Point; moved: boolean }
  | null;

const center = (node: DiagramNode): Point => ({ x: node.x + nodeWidth / 2, y: node.y + nodeHeight / 2 });
/** Where the line from a component's center toward a point leaves its border, with a small gap for the arrowhead. */
function border(from: Point, toward: Point, gap = 5): Point {
  const dx = toward.x - from.x, dy = toward.y - from.y;
  if (!dx && !dy) return from;
  const scale = 1 / Math.max(Math.abs(dx) / (nodeWidth / 2 + gap), Math.abs(dy) / (nodeHeight / 2 + gap));
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}
const shorten = (text: string, limit: number) => text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
const sameEdge = (edge: DiagramEdge, from: string, to: string) => edge.from === from && edge.to === to;

/**
 * The interview whiteboard: components dropped on a board and connected by
 * clicking. Click a palette item to place it, or drag it onto the board. Click a
 * component's handle, then the component it talks to; dragging from the handle
 * works too. Everything also works from the keyboard.
 */
export function WhiteboardCanvas({ board, onChange, readOnly = false, label = 'Whiteboard' }: {
  board: Board;
  onChange?: (board: Board) => void;
  readOnly?: boolean;
  label?: string;
}) {
  const ids = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svg = useRef<SVGSVGElement>(null), labelInput = useRef<HTMLInputElement>(null);
  const gesture = useRef<Gesture>(null), dragged = useRef(false), labelRecorded = useRef(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [placing, setPlacing] = useState<{ kind: ComponentKind; at: Point | null } | null>(null);
  const [history, setHistory] = useState<{ past: Board[]; future: Board[] }>({ past: [], future: [] });
  const [message, setMessage] = useState('');
  const [draftLabel, setDraftLabel] = useState('');

  const node = (id: string | null | undefined) => board.nodes.find(candidate => candidate.id === id);
  const selectedNode = selection?.type === 'node' ? node(selection.id) : undefined;
  const selectedEdge = selection?.type === 'edge' ? board.edges.find(edge => sameEdge(edge, selection.from, selection.to)) : undefined;
  const selectedKey = selectedNode ? `node:${selectedNode.id}` : selectedEdge ? `edge:${selectedEdge.from}:${selectedEdge.to}` : '';
  useEffect(() => {
    setDraftLabel(selectedNode?.label ?? selectedEdge?.label ?? '');
    labelRecorded.current = false;
  }, [selectedKey]);

  const commit = (next: Board, record = true) => {
    if (!onChange) return;
    if (record) setHistory(current => ({ past: [...current.past.slice(1 - historyLimit), board], future: [] }));
    onChange(next);
  };
  const undo = () => {
    const previous = history.past.at(-1);
    if (!previous || !onChange) return;
    setHistory({ past: history.past.slice(0, -1), future: [board, ...history.future] });
    onChange(previous);
    setMessage('Undone.');
  };
  const redo = () => {
    const [next, ...rest] = history.future;
    if (!next || !onChange) return;
    setHistory({ past: [...history.past, board], future: rest });
    onChange(next);
    setMessage('Redone.');
  };

  const toBoard = (clientX: number, clientY: number): Point | null => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  };
  const overBoard = (clientX: number, clientY: number) => {
    const rect = svg.current?.getBoundingClientRect();
    return !!rect && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
  };
  const nodeAt = (point: Point) => [...board.nodes].reverse()
    .find(candidate => point.x >= candidate.x && point.x <= candidate.x + nodeWidth && point.y >= candidate.y && point.y <= candidate.y + nodeHeight);

  const add = (kind: ComponentKind, at?: Point) => {
    if (board.nodes.length >= boardLimits.nodes) { setMessage(`A board holds up to ${boardLimits.nodes} components.`); return; }
    const position = at ? clampPosition(at.x - nodeWidth / 2, at.y - nodeHeight / 2) : freeSlot(board.nodes);
    const created: DiagramNode = { id: crypto.randomUUID(), kind, label: componentNames[kind], ...position };
    commit({ ...board, nodes: [...board.nodes, created] });
    setSelection({ type: 'node', id: created.id });
    setMessage(`Added ${componentNames[kind]}. Use its handle, or press C, to connect it.`);
  };
  const startConnecting = (from: string) => {
    setConnectingFrom(from);
    setSelection({ type: 'node', id: from });
    setMessage(`Connecting from ${node(from)?.label}: click the component it talks to, or press Escape to cancel.`);
  };
  const cancelConnecting = () => {
    if (!connectingFrom) return;
    setConnectingFrom(null);
    setPointer(null);
    setMessage('Connection cancelled.');
  };
  const finishConnecting = (to: string) => {
    const from = connectingFrom;
    setConnectingFrom(null);
    setPointer(null);
    if (!from || from === to) return;
    const names = `${node(from)?.label} to ${node(to)?.label}`;
    if (board.edges.some(edge => sameEdge(edge, from, to))) {
      setSelection({ type: 'edge', from, to });
      setMessage(`${names} are already connected.`);
      return;
    }
    const next = connect(board, from, to);
    if (!next) { setMessage(`A board holds up to ${boardLimits.edges} connections.`); return; }
    commit(next);
    setSelection({ type: 'edge', from, to });
    setMessage(`Connected ${names}. Add a label below if it helps.`);
  };
  const remove = (target: Selection) => {
    if (target?.type === 'node') {
      const removed = node(target.id);
      commit(removeComponent(board, target.id));
      setMessage(`Removed ${removed?.label}.`);
    } else if (target?.type === 'edge') {
      commit({ ...board, edges: board.edges.filter(edge => !sameEdge(edge, target.from, target.to)) });
      setMessage('Removed the connection.');
    }
    setSelection(null);
  };
  const move = (id: string, position: Point, record: boolean) =>
    commit({ ...board, nodes: board.nodes.map(candidate => candidate.id === id ? { ...candidate, ...clampPosition(position.x, position.y) } : candidate) }, record);

  // Pointer gestures are captured by the board, so a drag keeps working outside a component.
  const capture = (event: ReactPointerEvent) => { try { svg.current?.setPointerCapture(event.pointerId); } catch { /* the pointer is already gone */ } };
  const onNodePointerDown = (event: ReactPointerEvent, target: DiagramNode) => {
    if (readOnly || event.button !== 0) return;
    event.stopPropagation();
    if (connectingFrom) { finishConnecting(target.id); return; }
    const point = toBoard(event.clientX, event.clientY);
    if (!point) return;
    capture(event);
    gesture.current = { type: 'move', id: target.id, offset: { x: point.x - target.x, y: point.y - target.y }, start: point, moved: false };
    setSelection({ type: 'node', id: target.id });
  };
  const onHandlePointerDown = (event: ReactPointerEvent, target: DiagramNode) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const point = toBoard(event.clientX, event.clientY);
    if (!point) return;
    if (connectingFrom === target.id) { cancelConnecting(); return; }
    capture(event);
    gesture.current = { type: 'connect', from: target.id, start: point, moved: false };
    startConnecting(target.id);
    setPointer(point);
  };
  const onBoardPointerMove = (event: ReactPointerEvent) => {
    const point = toBoard(event.clientX, event.clientY);
    if (!point) return;
    if (connectingFrom) setPointer(point);
    const current = gesture.current;
    if (current?.type === 'move') {
      if (!current.moved && Math.hypot(point.x - current.start.x, point.y - current.start.y) < 4) return;
      const first = !current.moved;
      current.moved = true;
      move(current.id, { x: point.x - current.offset.x, y: point.y - current.offset.y }, first);
    } else if (current?.type === 'connect' && Math.hypot(point.x - current.start.x, point.y - current.start.y) >= 8) {
      current.moved = true;
    }
  };
  const onBoardPointerUp = (event: ReactPointerEvent) => {
    const current = gesture.current;
    gesture.current = null;
    if (current?.type !== 'connect' || !current.moved) return;
    // A drag from the handle connects where it is released; a plain click waits for a second click.
    const point = toBoard(event.clientX, event.clientY), target = point && nodeAt(point);
    if (target && target.id !== current.from) finishConnecting(target.id);
    else if (!target) cancelConnecting();
  };
  const onBackgroundPointerDown = () => {
    if (connectingFrom) cancelConnecting();
    setSelection(null);
  };

  // Palette items: a click places the component in the next free spot; a drag places it where it is dropped.
  const onPalettePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, kind: ComponentKind) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = false;
    gesture.current = { type: 'place', kind, start: { x: event.clientX, y: event.clientY }, moved: false };
  };
  const onPalettePointerMove = (event: ReactPointerEvent) => {
    const current = gesture.current;
    if (current?.type !== 'place') return;
    if (!current.moved && Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y) < 6) return;
    current.moved = true;
    dragged.current = true;
    setPlacing({ kind: current.kind, at: overBoard(event.clientX, event.clientY) ? toBoard(event.clientX, event.clientY) : null });
  };
  const onPalettePointerUp = (event: ReactPointerEvent) => {
    const current = gesture.current;
    gesture.current = null;
    setPlacing(null);
    if (current?.type !== 'place' || !current.moved) return;
    const point = overBoard(event.clientX, event.clientY) ? toBoard(event.clientX, event.clientY) : null;
    if (point) add(current.kind, point);
  };

  const onNodeKeyDown = (event: KeyboardEvent, target: DiagramNode) => {
    const step = event.shiftKey ? 64 : 16;
    const arrows: Record<string, Point> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
    if (arrows[event.key]) {
      event.preventDefault();
      move(target.id, { x: target.x + arrows[event.key].x, y: target.y + arrows[event.key].y }, true);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (connectingFrom && connectingFrom !== target.id) finishConnecting(target.id);
      else setSelection({ type: 'node', id: target.id });
    } else if (event.key === 'c' || event.key === 'C') {
      event.preventDefault();
      startConnecting(target.id);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove({ type: 'node', id: target.id });
    }
  };
  const onEdgeKeyDown = (event: KeyboardEvent, edge: DiagramEdge) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelection({ type: 'edge', from: edge.from, to: edge.to }); }
    else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove({ type: 'edge', from: edge.from, to: edge.to }); }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (connectingFrom) cancelConnecting();
      else setSelection(null);
      return;
    }
    if (event.target instanceof HTMLInputElement || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) { event.preventDefault(); undo(); }
    else if ((key === 'z' && event.shiftKey) || key === 'y') { event.preventDefault(); redo(); }
  };

  // Labels are edited in the inspector; the first keystroke of an edit is one undo step.
  const relabel = (text: string) => {
    setDraftLabel(text);
    const trimmed = text.trim();
    const record = !labelRecorded.current;
    if (selectedNode) {
      if (!trimmed) return;
      labelRecorded.current = true;
      commit({ ...board, nodes: board.nodes.map(candidate => candidate.id === selectedNode.id ? { ...candidate, label: trimmed.slice(0, boardLimits.label) } : candidate) }, record);
    } else if (selectedEdge) {
      labelRecorded.current = true;
      commit({ ...board, edges: board.edges.map(edge => edge === selectedEdge
        ? { from: edge.from, to: edge.to, ...(trimmed ? { label: trimmed.slice(0, boardLimits.edgeLabel) } : {}) } : edge) }, record);
    }
  };
  const retype = (kind: ComponentKind) => {
    if (!selectedNode) return;
    const named = selectedNode.label === componentNames[selectedNode.kind];
    commit({ ...board, nodes: board.nodes.map(candidate => candidate.id === selectedNode.id
      ? { ...candidate, kind, label: named ? componentNames[kind] : candidate.label } : candidate) });
  };
  const reverse = (edge: DiagramEdge) => {
    if (board.edges.some(candidate => sameEdge(candidate, edge.to, edge.from))) { setMessage('The reverse connection already exists.'); return; }
    commit({ ...board, edges: board.edges.map(candidate => candidate === edge ? { ...edge, from: edge.to, to: edge.from } : candidate) });
    setSelection({ type: 'edge', from: edge.to, to: edge.from });
  };

  const edgeGeometry = (edge: DiagramEdge) => {
    const from = node(edge.from), to = node(edge.to);
    if (!from || !to) return null;
    let a = center(from), b = center(to);
    // A connection and its reverse are drawn side by side instead of on top of each other.
    if (board.edges.some(candidate => sameEdge(candidate, edge.to, edge.from))) {
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / length * 7, ny = (b.x - a.x) / length * 7;
      a = { x: a.x + nx, y: a.y + ny };
      b = { x: b.x + nx, y: b.y + ny };
    }
    const start = border(a, b), end = border(b, a);
    return { start, end, middle: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } };
  };

  const describe = whiteboardText(board);
  const connectingNode = node(connectingFrom);
  const status = connectingNode
    ? `Connecting from ${connectingNode.label}: click the component it talks to. Escape cancels.`
    : message;

  if (readOnly) {
    return <div className="whiteboard read-only">
      <div className="wb-canvas">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={describe || `${label}: nothing drawn yet`}>
          <Defs ids={ids}/>
          <rect className="wb-background" width={width} height={height} fill={`url(#${ids}-dots)`}/>
          {board.edges.map(edge => <EdgeShape key={`${edge.from}:${edge.to}`} ids={ids} edge={edge} geometry={edgeGeometry(edge)}/>)}
          {board.nodes.map(item => <NodeShape key={item.id} node={item}/>)}
        </svg>
      </div>
    </div>;
  }

  return <div className={`whiteboard${connectingFrom ? ' connecting' : ''}`} role="group" aria-label={label} onKeyDown={onKeyDown}>
    <div className="wb-toolbar">
      <div className="wb-palette" role="group" aria-label="Components">
        {componentKinds.map(kind => {
          const Icon = icons[kind];
          return <button type="button" key={kind} className="wb-chip" aria-label={`Add ${componentNames[kind]}`} title="Click to add, or drag onto the board"
            disabled={board.nodes.length >= boardLimits.nodes}
            onPointerDown={event => onPalettePointerDown(event, kind)} onPointerMove={onPalettePointerMove} onPointerUp={onPalettePointerUp}
            onPointerCancel={() => { gesture.current = null; setPlacing(null); }}
            onClick={() => { if (dragged.current) dragged.current = false; else add(kind); }}>
            <Icon size={14} aria-hidden="true"/><span>{componentNames[kind]}</span>
          </button>;
        })}
      </div>
      <div className="wb-actions">
        <button type="button" className="icon-button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!history.past.length} onClick={undo}><Undo2 size={16}/></button>
        <button type="button" className="icon-button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!history.future.length} onClick={redo}><Redo2 size={16}/></button>
        <button type="button" className="icon-button" aria-label="Export whiteboard" title="Export as JSON" onClick={() => download('whiteboard.json', JSON.stringify(board, null, 2))}><Download size={16}/></button>
      </div>
    </div>
    <div className="wb-canvas">
      <svg ref={svg} viewBox={`0 0 ${width} ${height}`} aria-label="Whiteboard canvas" aria-describedby={`${ids}-help`}
        onPointerMove={onBoardPointerMove} onPointerUp={onBoardPointerUp} onPointerCancel={() => { gesture.current = null; }}>
        <Defs ids={ids}/>
        <rect className="wb-background" width={width} height={height} fill={`url(#${ids}-dots)`} onPointerDown={onBackgroundPointerDown}/>
        {board.edges.map(edge => {
          const selected = !!selectedEdge && sameEdge(selectedEdge, edge.from, edge.to);
          return <g key={`${edge.from}:${edge.to}`} className={`wb-edge${selected ? ' selected' : ''}`} role="button" tabIndex={0} aria-pressed={selected}
            aria-label={`Connection ${node(edge.from)?.label} to ${node(edge.to)?.label}${edge.label ? `, ${edge.label}` : ''}. Delete removes it.`}
            onPointerDown={event => { event.stopPropagation(); if (connectingFrom) cancelConnecting(); setSelection({ type: 'edge', from: edge.from, to: edge.to }); }}
            onKeyDown={event => onEdgeKeyDown(event, edge)}>
            <EdgeShape ids={ids} edge={edge} geometry={edgeGeometry(edge)} selected={selected} interactive/>
          </g>;
        })}
        {connectingNode && pointer && nodeAt(pointer)?.id !== connectingNode.id && (() => {
          const start = border(center(connectingNode), pointer);
          return <line className="wb-preview" x1={start.x} y1={start.y} x2={pointer.x} y2={pointer.y} markerEnd={`url(#${ids}-arrow)`}/>;
        })()}
        {board.nodes.map(item => {
          const selected = selectedNode?.id === item.id, source = connectingFrom === item.id;
          return <g key={item.id} transform={`translate(${item.x} ${item.y})`} role="button" tabIndex={0} aria-pressed={selected}
            className={`wb-node${selected ? ' selected' : ''}${source ? ' source' : ''}${connectingFrom && !source ? ' target' : ''}`}
            aria-label={`${componentText(item)}. ${connectingFrom && !source ? 'Press Enter to connect here.' : 'Press C to connect, arrow keys to move, Delete to remove.'}`}
            onPointerDown={event => onNodePointerDown(event, item)} onKeyDown={event => onNodeKeyDown(event, item)}
            onDoubleClick={() => { setSelection({ type: 'node', id: item.id }); requestAnimationFrame(() => labelInput.current?.select()); }}>
            <NodeShape node={item} placed/>
            <g className="wb-handle" transform={`translate(${nodeWidth} ${nodeHeight / 2})`} aria-hidden="true" onPointerDown={event => onHandlePointerDown(event, item)}>
              <title>{`Connect from ${item.label}`}</title>
              <circle r="10"/><path d="M-4 0H4M0 -4V4"/>
            </g>
          </g>;
        })}
        {placing?.at && <g className="wb-ghost" transform={`translate(${clampPosition(placing.at.x - nodeWidth / 2, placing.at.y - nodeHeight / 2).x} ${clampPosition(placing.at.x - nodeWidth / 2, placing.at.y - nodeHeight / 2).y})`}>
          <NodeShape node={{ id: 'ghost', kind: placing.kind, label: componentNames[placing.kind], x: 0, y: 0 }} placed/>
        </g>}
        {!board.nodes.length && <text className="wb-empty" x={width / 2} y={height / 2} textAnchor="middle">Click a component above, or drag it here.</text>}
      </svg>
    </div>
    <p className="wb-status" role="status" aria-live="polite">{status}</p>
    <div className="wb-inspector">
      {selectedNode ? <>
        <label className="wb-field"><span>Label</span>
          <input ref={labelInput} value={draftLabel} maxLength={boardLimits.label} aria-label="Component label"
            onChange={event => relabel(event.target.value)} onBlur={() => { if (!draftLabel.trim()) setDraftLabel(selectedNode.label); labelRecorded.current = false; }}/>
        </label>
        <Select aria-label="Component type" className="wb-kind" value={selectedNode.kind} onValueChange={value => retype(value as ComponentKind)}
          options={componentKinds.map(kind => ({ value: kind, label: componentNames[kind] }))}/>
        <button type="button" className="button secondary small" onClick={() => startConnecting(selectedNode.id)}><Cable size={14}/> Connect from here</button>
        <button type="button" className="text-button" onClick={() => remove({ type: 'node', id: selectedNode.id })}><Trash2 size={14}/> Remove component</button>
      </> : selectedEdge ? <>
        <span className="wb-edge-name">{node(selectedEdge.from)?.label} → {node(selectedEdge.to)?.label}</span>
        <label className="wb-field"><span>Label</span>
          <input ref={labelInput} value={draftLabel} maxLength={boardLimits.edgeLabel} list={`${ids}-suggestions`} placeholder="e.g. async, reads" aria-label="Connection label"
            onChange={event => relabel(event.target.value)} onBlur={() => { labelRecorded.current = false; }}/>
        </label>
        <datalist id={`${ids}-suggestions`}>{connectionSuggestions.map(suggestion => <option key={suggestion} value={suggestion}/>)}</datalist>
        <button type="button" className="button secondary small" onClick={() => reverse(selectedEdge)}><ArrowLeftRight size={14}/> Reverse</button>
        <button type="button" className="text-button" onClick={() => remove({ type: 'edge', from: selectedEdge.from, to: selectedEdge.to })}><Trash2 size={14}/> Remove connection</button>
      </> : <p id={`${ids}-help`} className="fine-print">
        Click a component to add it, or drag it onto the board. To connect, click a component's <strong>+</strong> handle and then the component it talks to.
        Select anything to rename, label or remove it. Keyboard: Tab to a component, C to connect, Enter on the target, arrow keys to move, Delete to remove.
      </p>}
    </div>
    <details className="wb-text">
      <summary>What the examiner reads <span>{board.nodes.length} components · {board.edges.length} connections</span></summary>
      <p>{describe || 'Nothing drawn yet.'}</p>
    </details>
  </div>;
}

function Defs({ ids }: { ids: string }) {
  return <defs>
    <pattern id={`${ids}-dots`} width="16" height="16" patternUnits="userSpaceOnUse"><circle className="wb-dot" cx="1.5" cy="1.5" r="1.2"/></pattern>
    <marker id={`${ids}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
      <path className="wb-arrowhead" d="M0 0L10 5L0 10z"/>
    </marker>
    <marker id={`${ids}-arrow-selected`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
      <path className="wb-arrowhead selected" d="M0 0L10 5L0 10z"/>
    </marker>
  </defs>;
}

function EdgeShape({ ids, edge, geometry, selected = false, interactive = false }: {
  ids: string; edge: DiagramEdge; geometry: { start: Point; end: Point; middle: Point } | null; selected?: boolean; interactive?: boolean;
}) {
  if (!geometry) return null;
  const { start, end, middle } = geometry;
  return <>
    {interactive && <line className="wb-edge-hit" x1={start.x} y1={start.y} x2={end.x} y2={end.y}/>}
    <line className="wb-edge-line" x1={start.x} y1={start.y} x2={end.x} y2={end.y} markerEnd={`url(#${ids}-arrow${selected ? '-selected' : ''})`}/>
    {edge.label && <text className="wb-edge-label" x={middle.x} y={middle.y - 6} textAnchor="middle">{shorten(edge.label, 24)}</text>}
  </>;
}

function NodeShape({ node, placed = false }: { node: DiagramNode; placed?: boolean }) {
  const Icon = icons[node.kind], named = node.label === componentNames[node.kind];
  const shape = <>
    <title>{componentText(node)}</title>
    <rect className="wb-node-box" width={nodeWidth} height={nodeHeight} rx="8"/>
    <Icon className="wb-node-icon" x={12} y={nodeHeight / 2 - 11} width={22} height={22} aria-hidden="true"/>
    <text className="wb-node-label" x={44} y={named ? nodeHeight / 2 + 5 : 25}>{shorten(node.label, 14)}</text>
    {!named && <text className="wb-node-kind" x={44} y={42}>{componentNames[node.kind]}</text>}
  </>;
  return placed ? shape : <g transform={`translate(${node.x} ${node.y})`} className="wb-node">{shape}</g>;
}
