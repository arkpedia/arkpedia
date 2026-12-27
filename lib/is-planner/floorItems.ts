import type { FloorDraft, FloorTwoData } from './floorDraft';
import type { FloorMove, FloorPath } from './floorRoute';

export type RouteMode = 'walk' | 'save' | 'spend';

interface Prefix {
  id: number;
  flags: number;
  steps: FloorMove[];
  consumed?: string;
  needed: number;
  net: number;
  fights: number;
  hidden: number;
  paid: number;
}

interface Search {
  draft: FloorDraft;
  graph: number[][];
  escape: Map<number, number[]>;
  via?: number;
  target?: string;
  risks: Set<string>;
  rewards: Set<string>;
  expiring: Set<string>;
  jumps: (from: number) => FloorMove[];
  consider: (steps: FloorMove[]) => void;
}

function cheaper(prior: Prefix, needed: number, net: number, paid: number, fights: number, hidden: number) {
  return !prior || (needed - prior.needed || net - prior.net || paid - prior.paid ||
    fights - prior.fights || hidden - prior.hidden) < 0;
}

// A bounded search over zero, one and two charges. Walking edges are relaxed
// within each layer. Keep the cheapest, safest and most charge-efficient
// prefixes separately, including whether the required stop has been visited.
// This compares useful combinations, not every possible order of detours.
export function itemPaths({ draft, graph, escape, via, target, risks, rewards, expiring, jumps, consider }: Search) {
  const { current, exits, resolved, nodes, uses } = draft;
  if (current === null) return;
  const terminal = new Set(exits);
  const cleared = new Set([...resolved, current, ...exits]);
  const arcs = new Map<number, FloorMove[]>();
  const first: Prefix = { id: current, flags: 0, steps: [], needed: 0, net: 0, fights: 0, hidden: 0, paid: 0 };
  const start = () => new Map<number, Prefix[]>();
  let layer = start();
  layer.set(current, [first, first, first]);

  function extend(next: Map<number, Prefix[]>, path: Prefix, step: FloorMove, last = false) {
    const id = step.to, kind = nodes[id];
    const item = step.artifact;
    if (item && item === path.consumed) return;
    const consumed = last ? undefined : path.consumed ?? (item && uses[item] === 1 ? item : undefined);
    const flags = path.flags | Number(id === via) | (target && kind === target && !cleared.has(id) ? 2 : 0);
    const key = flags * graph.length + id;
    const slots = next.get(key) ?? [];
    const needed = Math.max(path.needed, path.net + step.energy);
    const net = path.net + step.energy - (step.gain ?? 0);
    const paid = path.paid + Number(!!item && !expiring.has(item));
    const fights = path.fights + Number(!cleared.has(id) && risks.has(kind));
    const hidden = path.hidden + Number(!cleared.has(id) && !kind);
    const best = cheaper(slots[0], needed, net, paid, fights, hidden);
    // The cheapest first jump can use up the only item that reaches the
    // exit. Keep a fallback that still has that charge for the second jump.
    const fallback = !best && slots[0].consumed && slots[0].consumed !== consumed &&
      cheaper(slots[3], needed, net, paid, fights, hidden);
    const safe = slots[1], conserved = slots[2];
    const safer = !safe || (fights - safe.fights || hidden - safe.hidden || needed - safe.needed ||
      net - safe.net || paid - safe.paid) < 0;
    const save = !conserved || (paid - conserved.paid || needed - conserved.needed || net - conserved.net ||
      fights - conserved.fights || hidden - conserved.hidden) < 0;
    if (!best && !safer && !save && !fallback) return;
    const prefix = { id, flags, steps: [...path.steps, step], consumed, needed, net, fights, hidden, paid };
    if (best) {
      if (!consumed) slots.length = 3;
      else if (slots[0] && slots[0].consumed !== consumed) slots[3] = slots[0];
      slots[0] = prefix;
    } else if (fallback) slots[3] = prefix;
    if (safer) slots[1] = prefix;
    if (save) slots[2] = prefix;
    next.set(key, slots);
    return prefix;
  }

  for (let count = 0; count <= 2; count++) {
    const queue = [...new Set([...layer.values()].flat())];
    for (let i = 0; i < queue.length && i < graph.length * 64; i++) {
      const prefix = queue[i];
      if (terminal.has(prefix.id) || prefix.steps.length >= graph.length * 2) continue;
      for (const to of graph[prefix.id]) {
        const next = extend(layer, prefix, { from: prefix.id, to, energy: 1 });
        if (next) queue.push(next);
      }
    }
    const next = start();
    for (const prefix of new Set([...layer.values()].flat())) {
      const { id, steps } = prefix;
      const tail = escape.get(id);
      if (count && tail && (!tail.length || rewards.has(nodes[id]))) {
        const rest = tail.map((to, i) => ({ from: i ? tail[i - 1] : id, to, energy: 1 }));
        consider([...steps, ...rest]);
      }
      if (count === 2 || terminal.has(id)) continue;
      if (!arcs.has(id)) arcs.set(id, jumps(id).filter(step =>
        step.artifact && (!step.energy || step.gain || !graph[id].includes(step.to))));
      for (const move of arcs.get(id)!) extend(next, prefix, move, count === 1);
    }
    layer = next;
  }
}

export function tradeoffText(path: FloorPath, walk: FloorPath | undefined, data: FloorTwoData): string {
  const details = Object.entries(path.spent).map(([id, count]) => {
    const item = data.artifacts.find(entry => entry.id === id);
    const at = path.steps.flatMap((step, i) => step.artifact === id ? [i + 1] : []).join(' and ');
    const expires = item?.expires ? ' (expires this floor)' : '';
    return `${item?.name ?? id}${expires} on move${count === 1 ? '' : 's'} ${at} · ${path.remaining[id]} left`;
  });
  if (!details.length) return 'Walk without using any charges.';
  if (!walk || walk.goal !== path.goal) return [...details, 'No walking route reaches this goal.'].join('. ');
  const energy = walk.energy - path.energy, fights = walk.combat - path.combat;
  const cost = energy === 0 ? 'the same starting Energy' : `${Math.abs(energy)} ${energy > 0 ? 'less' : 'more'} starting Energy`;
  const battles = fights === 0 ? 'the same number of known fights' :
    `${Math.abs(fights)} ${fights > 0 ? 'fewer' : 'more'} known fight${Math.abs(fights) === 1 ? '' : 's'}`;
  return [...details, `Compared with walking, this route needs ${cost} and has ${battles}.`].join('. ');
}
