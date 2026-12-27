import type { RouteStatus } from './guide';
import { floorSnapshot, type FloorDraft, type FloorTwoData } from './floorDraft';
import { itemPaths, type RouteMode } from './floorItems';
export { tradeoffText, type RouteMode } from './floorItems';
export * from './floorDraft';

export interface FloorMove {
  from: number;
  to: number;
  energy: number;
  artifact?: string;
  gain?: number;
}

export interface FloorPath {
  goal: 'direct' | 'safe' | 'reward' | 'ending' | 'via';
  cells: number[];
  steps: FloorMove[];
  energy: number;
  shortage: number;
  left: number;
  spent: Record<string, number>;
  remaining: Record<string, number>;
  combat: number;
  unknown: number;
  rewards: number;
}

export interface FloorPlan {
  paths: FloorPath[];
  options: Record<RouteMode, FloorPath[]>;
  moves: FloorMove[];
  issue?: 'position' | 'exit' | 'unreachable' | 'arrived' | 'unresolved';
  target?: string;
}

const battles = new Set(['BATTLE_NORMAL', 'BATTLE_ELITE', 'BATTLE_SAVAGE', 'BATTLE_BOSS', 'DUEL']);
const opportunities = new Set(['REST', 'WISH', 'EXPEDITION', 'INCIDENT', 'SACRIFICE', 'BATTLE_SHOP', 'SCRAP_SHOP']);
// Err on the side of omitting an uncertain destination for an EVENTS-only item.
// In particular, a hidden node is never presumed to be a non-combat event.
const events = new Set(['REST', 'INCIDENT', 'WISH', 'SACRIFICE', 'EXPEDITION', 'PORTAL', 'STORY', 'FINAL', 'EVACUATE']);

function targetNode(floor: number, status?: RouteStatus) {
  if (!status || status.conflict || status.steps[1]?.done) return;
  if (floor >= 2 && floor <= 4 && status.ending.id === 'ro6_ending_3') return 'EXPEDITION';
  if (floor >= 2 && floor <= 3 && status.ending.id === 'ro6_ending_2') return 'BATTLE_SHOP';
}

function walkingGraph(draft: FloorDraft) {
  const graph = Array.from({ length: draft.width * draft.height }, (): number[] => []);
  for (const [a, b] of draft.edges) {
    graph[a].push(b);
    graph[b].push(a);
  }
  return graph.map(neighbours => neighbours.sort((a, b) => a - b));
}

function nextMoves(draft: FloorDraft, data: FloorTwoData, graph: number[][], from = draft.current): FloorMove[] {
  if (from === null || draft.exits.includes(from)) return [];
  const moves: FloorMove[] = graph[from].map(to => ({ from, to, energy: 1 }));
  if (draft.checkCharges) return moves;
  const known = new Set([...draft.edges.flat(), ...draft.exits, ...draft.resolved, ...Object.keys(draft.nodes).map(Number)]);
  for (const item of data.artifacts) {
    const uses = draft.uses[item.id];
    if (item.random || draft.unknownUses?.includes(item.id) || !Number.isInteger(uses) || uses < 1 || uses > item.uses) continue;
    for (const to of known) {
      if (from === to) continue;
      const dx = to % draft.width - from % draft.width;
      const dy = Math.floor(to / draft.width) - Math.floor(from / draft.width);
      if (item.offsets && !item.offsets.some(([x, y]) => dx === x && dy === y)) continue;
      const kind = draft.nodes[to];
      if (!item.targets.some(target => target === 'ALL' || target === kind ||
        (target === 'EVENTS' && events.has(kind)))) continue;
      moves.push({ from, to, artifact: item.id, energy: item.energyCost, ...(item.energyGain && { gain: item.energyGain }) });
    }
  }
  return moves;
}

// Confirm just one edge. A stale or hand-edited suggestion cannot teleport,
// change the item's price, bypass an unresolved encounter or overspend.
export function moveFloor(draft: FloorDraft, data: FloorTwoData, move: FloorMove): FloorDraft {
  const { current, energy, uses, resolved } = draft;
  if (current === null || !resolved.includes(current) || current !== move.from) return draft;
  const allowed = nextMoves(draft, data, walkingGraph(draft)).find(step =>
    step.to === move.to && step.artifact === move.artifact);
  if (!allowed || allowed.energy > energy) return draft;
  const id = allowed.artifact;
  return {
    ...draft, current: allowed.to, energy: Math.min(999, energy - allowed.energy + (allowed.gain ?? 0)),
    uses: id ? { ...uses, [id]: uses[id] - 1 } : uses,
    history: [...draft.history.slice(-31), floorSnapshot(draft)],
  };
}

type Goal = FloorPath['goal'];
const modes: RouteMode[] = ['walk', 'save', 'spend'];
function score(path: FloorPath, mode: RouteMode, charges: number, reusable: number) {
  const { goal, shortage, energy, combat, rewards, unknown, steps } = path;
  // Stay within budget if possible. Save protects reusable charges unless
  // they reduce a shortfall. Both modes prefer the expiring item on a tie.
  const budget = mode === 'save' ? [shortage, reusable] : [shortage];
  const tie = [reusable, charges, steps.length];
  if (goal === 'safe') return [...budget, combat, unknown, energy, ...tie];
  if (goal === 'reward') return [...budget, -rewards, energy, combat, unknown, ...tie];
  return [...budget, energy, combat, unknown, ...tie];
}

function better(a: number[], b: number[]) {
  const difference = a.findIndex((value, i) => value !== b[i]);
  return difference >= 0 && a[difference] < b[difference];
}

// A required stop can be on a dead end. A reverse breadth-first pass gives
// a way back out without charging the same fight twice or crossing an exit.
function escapeRoutes({ exits, nodes, resolved }: FloorDraft, graph: number[][]) {
  function rank(tail: number[]) {
    const stops = tail.filter(id => !resolved.includes(id) && !exits.includes(id));
    return [tail.length, stops.filter(id => battles.has(nodes[id])).length,
      stops.filter(id => !nodes[id]).length, -stops.filter(id => opportunities.has(nodes[id])).length];
  }
  const queue = [...exits];
  const escape = new Map(exits.map(exit => [exit, [] as number[]]));
  for (const cell of queue) {
    for (const previous of graph[cell]) {
      const next = [cell, ...escape.get(cell)!];
      const prior = escape.get(previous);
      if (!prior) queue.push(previous);
      // All alternatives of the same length arrive before this cell's turn.
      if (!prior || better(rank(next), rank(prior))) escape.set(previous, next);
    }
  }
  return escape;
}

export function planFloor(draft: FloorDraft, data: FloorTwoData, status?: RouteStatus, via?: number, mode: RouteMode = 'spend'): FloorPlan {
  const { current, exits, nodes, energy, resolved } = draft;
  const target = targetNode(draft.floor, status);
  const plan: FloorPlan = { paths: [], moves: [], options: { walk: [], save: [], spend: [] }, target };
  if (current === null) return { ...plan, issue: 'position' };
  if (!exits.length) return { ...plan, issue: 'exit' };
  if (exits.includes(current)) return { ...plan, issue: 'arrived' };
  const graph = walkingGraph(draft);
  const moves = nextMoves(draft, data, graph);
  if (!resolved.includes(current)) plan.issue = 'unresolved';
  else plan.moves = moves;
  const escape = escapeRoutes(draft, graph);
  const start = current;
  const expiring = new Set(data.artifacts.filter(item => item.expires).map(item => item.id));
  const best = new Map<string, { path: FloorPath; score: number[] }>();
  const goals: Goal[] = ['direct', 'safe', 'reward', 'ending', 'via'];

  function consider(steps: FloorMove[]) {
    const cells = [start, ...steps.map(step => step.to)];
    let combat = 0, rewards = 0, unknown = 0, meetsTarget = false;
    for (const id of new Set(cells.slice(1))) {
      if (id === current || resolved.includes(id)) continue;
      if (exits.includes(id) && nodes[id] !== 'BATTLE_BOSS') continue;
      const kind = nodes[id];
      if (!kind) unknown++;
      if (battles.has(kind)) combat++;
      if (opportunities.has(kind)) rewards++;
      if (target && kind === target) meetsTarget = true;
    }
    const spent: Record<string, number> = {};
    const remaining = { ...draft.uses };
    let needed = 0, net = 0, left = energy, charges = 0, reusable = 0;
    for (const { artifact, energy: cost, gain = 0 } of steps) {
      // A refund is available only after paying to reach that move.
      needed = Math.max(needed, net + cost);
      net += cost - gain;
      left = Math.min(999, left - cost + gain);
      if (!artifact) continue;
      charges++;
      if (!expiring.has(artifact)) reusable++;
      spent[artifact] = (spent[artifact] ?? 0) + 1;
      remaining[artifact]--;
    }
    for (const goal of goals) {
      if (goal === 'ending' && !meetsTarget) continue;
      if (goal === 'via' && (via === undefined || !cells.includes(via))) continue;
      const path = { goal, cells, steps, energy: needed, shortage: Math.max(0, needed - energy),
        left, spent, remaining, combat, unknown, rewards };
      for (const strategy of modes) {
        if (charges && strategy === 'walk') continue;
        const key = strategy + goal;
        const rank = score(path, strategy, charges, reusable);
        const previous = best.get(key);
        if (!previous || better(rank, previous.score)) best.set(key, { path, score: rank });
      }
    }
  }

  // Layered BFS. For each cell and walk length retain the safest prefix.
  // Revisit a cell at greater cost only if it avoids fights or unknowns.
  // This keeps budget-sensitive alternatives without enumerating every
  // simple walk on a fully connected 10×5 board. Reward detours compare
  // reachable stops followed by a shortest escape, not exhaustive tours.
  type Prefix = { cells: number[]; risk: number[] };
  function risk(id: number, [fights, hidden, reward]: number[] = [0, 0, 0]) {
    const kind = nodes[id];
    if (id === current || resolved.includes(id) || exits.includes(id)) return [fights, hidden, reward];
    return [fights + Number(battles.has(kind)), hidden + Number(!kind), reward - Number(opportunities.has(kind))];
  }
  for (const first of moves) {
    if (first.artifact) continue;
    const seen = new Map<number, number[]>();
    let layer = new Map<number, Prefix>([[first.to, { cells: [current, first.to], risk: risk(first.to) }]]);
    for (let depth = 0; depth < graph.length && layer.size; depth++) {
      const nextLayer = new Map<number, Prefix>();
      for (const [id, prefix] of layer) {
        const tail = escape.get(id);
        if (!tail) continue;
        const previous = seen.get(id);
        const safety = prefix.risk.slice(0, 2);
        if (previous && !better(safety, previous)) continue;
        seen.set(id, safety);
        if (!tail.length || id === via || opportunities.has(nodes[id])) {
          const cells = [...prefix.cells, ...tail];
          consider(cells.slice(1).map((to, i) => ({ from: cells[i], to, energy: 1 })));
        }
        if (!tail.length) continue;
        for (const next of graph[id]) {
          const rank = risk(next, prefix.risk);
          const other = nextLayer.get(next);
          if (!other || better(rank, other.risk)) nextLayer.set(next, { cells: [...prefix.cells, next], risk: rank });
        }
      }
      layer = nextLayer;
    }
  }
  if (!draft.checkCharges && data.artifacts.some(item => !item.random && draft.uses[item.id] > 0)) {
    itemPaths({ draft, graph, escape, via, target, risks: battles, rewards: opportunities, expiring,
      jumps: from => nextMoves(draft, data, graph, from), consider });
  }
  for (const strategy of modes) {
    plan.options[strategy] = goals.flatMap(goal => best.get(strategy + goal)?.path ?? []);
  }
  plan.paths = plan.options[mode];
  if (!plan.paths.length && !plan.issue) plan.issue = 'unreachable';
  return plan;
}
