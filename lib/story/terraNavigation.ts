import type { TerraArc, TerraEdge, TerraNode } from './terraGraph';
import type { StoryPoint } from './terraLayout';

type ReadingState = 'partial' | 'read' | 'unread' | undefined;

/** Enter through a place, then stay on its reading line even as the action
 * moves elsewhere. Optional side paths remain directly selectable. */
export function resumeStory(arc: TerraArc, start: TerraNode, edges: TerraEdge[], state: (node: TerraNode) => ReadingState) {
  const connected = new Set([start.id]);
  for (const node of arc.nodes) {
    if (edges.some(edge => !edge.dashed && connected.has(edge.from) && edge.to === node.id)) connected.add(node.id);
  }
  const rest = arc.nodes.slice(arc.nodes.indexOf(start));
  const line = connected.size > 1 ? rest.filter(n => connected.has(n.id)) :
    rest.filter(n => n === start || !n.notes.includes('OPTIONAL') && !edges.some(e => e.to === n.id && e.dashed));
  let first: TerraNode | undefined, gap: TerraNode | undefined;
  for (const node of line) {
    const status = state(node);
    if (status === 'partial') return node;
    if (status === 'unread') gap ??= node;
    if (status) first ??= node;
  }
  return gap ?? first ?? rest.find(n => state(n)) ?? start;
}

/** On the main axis follow an authored edge, solid before optional.
 * Perpendicular arrows move to a connected branch in that direction. */
export function linkedStory(source: TerraNode, key: string, compact: boolean, points: StoryPoint[], edges: TerraEdge[]) {
  const from = points.find(p => p.node.id === source.id);
  if (!from) return;
  const forward = key === (compact ? 'ArrowDown' : 'ArrowRight');
  const back = key === (compact ? 'ArrowUp' : 'ArrowLeft');
  const cross = compact ? 'x' : 'y';
  const sign = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1;
  const choices = edges.flatMap(edge => {
    const next = edge.from === source.id;
    if (!next && edge.to !== source.id) return [];
    const to = points.find(p => p.node.id === (next ? edge.to : edge.from));
    if (!to) return [];
    const offset = to[cross] - from[cross];
    if (forward || back) {
      if (next !== forward) return [];
      return [{ node: to.node, rank: (edge.dashed ? 1e5 : 0) + Math.abs(offset) }];
    }
    if (offset * sign <= 1) return [];
    return [{ node: to.node, rank: Math.hypot(to.x - from.x, to.y - from.y) }];
  });
  return choices.sort((a, b) => a.rank - b.rank)[0]?.node;
}
