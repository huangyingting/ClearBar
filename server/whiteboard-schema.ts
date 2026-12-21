import { z } from 'zod';
import { boardIssue, boardLimits, boardSize, componentKinds } from '../shared/whiteboard';

/** One definition of a valid whiteboard for every route that accepts or stores one. */
const id = z.string().trim().min(1).max(80);
export const diagramNodeSchema = z.strictObject({
  id,
  kind: z.enum(componentKinds),
  label: z.string().trim().min(1).max(boardLimits.label),
  x: z.number().finite().min(0).max(boardSize.width - boardSize.nodeWidth),
  y: z.number().finite().min(0).max(boardSize.height - boardSize.nodeHeight),
});
export const diagramEdgeSchema = z.strictObject({ from: id, to: id, label: z.string().trim().min(1).max(boardLimits.edgeLabel).optional() });
export const diagramNodesSchema = z.array(diagramNodeSchema).max(boardLimits.nodes);
export const diagramEdgesSchema = z.array(diagramEdgeSchema).max(boardLimits.edges);

/** Adds a schema issue when edges reference missing components, loop, or repeat. */
export function consistentBoard(board: { nodes: z.infer<typeof diagramNodeSchema>[]; edges: z.infer<typeof diagramEdgeSchema>[] }, context: z.RefinementCtx) {
  const issue = boardIssue(board.nodes, board.edges);
  if (issue) context.addIssue({ code: 'custom', message: issue });
}
export const whiteboardSchema = z.strictObject({ nodes: diagramNodesSchema, edges: diagramEdgesSchema }).superRefine(consistentBoard);
