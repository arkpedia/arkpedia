import { packPageProps, unpackPageProps } from '@/lib/content/pageRows';
import type { TrackerBacklog } from './backlogPageData';
import { packSeries, restoreSeries } from './rewardTrackerSeries';

function stageKeys(backlog: TrackerBacklog) {
  const result = new Set<string>();
  for (const row of [...backlog.chapters, ...backlog.playable]) {
    for (const id of row.stages ?? []) result.add(id);
  }
  for (const { id } of [...backlog.resources, ...backlog.annihilation]) result.add(id.slice(id.indexOf(':') + 1));
  return result;
}

// The cost map is normally sorted. Missing costs stay missing, even when the
// same stage occurs more than once. Keep other orders and unusual maps intact.
type Costs = [extras: string[], amounts: (number | null)[]];
function packCosts(backlog: TrackerBacklog) {
  const costs = backlog.stageSanity;
  if (!costs) return costs;
  const keys = Object.keys(costs);
  if (keys.some((key, i) => typeof costs[key] !== 'number' || (i > 0 && key < keys[i - 1]))) return costs;
  const stages = stageKeys(backlog);
  const extras = keys.filter(id => !stages.has(id));
  const amounts = [...stages, ...extras].sort().map(id => Object.hasOwn(costs, id) ? costs[id] : null);
  return [extras, amounts] satisfies Costs;
}

const paradoxId = (operator: string) => `paradox:mem_${operator.slice(operator.indexOf('_', 5) + 1)}_1`;

function encodeBacklog(backlog: TrackerBacklog) {
  function stage<T extends { stages?: string[]; stageCodes?: string[] }>(row: T) {
    return {
      ...row,
      ...(row.stages && { stages: packSeries(row.stages, '#f#') }),
      ...(row.stageCodes && { stageCodes: packSeries(row.stageCodes, ' CM') }),
    };
  }
  return {
    ...backlog,
    chapters: backlog.chapters.map(stage), playable: backlog.playable.map(stage),
    ...(backlog.stageSanity && { stageSanity: packCosts(backlog) }),
    ...(backlog.paradox && { paradox: backlog.paradox.map(row => {
      const op = row.operatorId;
      if (op == null) return row;
      return { ...row, id: row.id === paradoxId(op) ? 0 as const : row.id,
        operatorId: op.startsWith('char_') && op[5] !== '!' ? op.slice(5) : '!' + op };
    }) }),
  };
}

export function packTrackerBacklog(backlog: TrackerBacklog) {
  return packPageProps(encodeBacklog(backlog), ['chapters', 'playable', 'paradox', 'resources', 'annihilation', 'freeRewards', 'beginnerRewards']);
}

export function restoreTrackerRows(wire: ReturnType<typeof packTrackerBacklog>): TrackerBacklog {
  const backlog = unpackPageProps<ReturnType<typeof encodeBacklog>>(wire);
  function stage<T extends { stages?: string[]; stageCodes?: string[] }>(row: T) {
    return {
      ...row,
      ...(row.stages && { stages: restoreSeries(row.stages, '#f#') }),
      ...(row.stageCodes && { stageCodes: restoreSeries(row.stageCodes, ' CM') }),
    };
  }
  const result = {
    ...backlog, chapters: backlog.chapters.map(stage), playable: backlog.playable.map(stage),
    ...(backlog.paradox && { paradox: backlog.paradox.map(row => {
      const op = row.operatorId;
      if (op == null) return row;
      const operatorId = op.startsWith('!') ? op.slice(1) : 'char_' + op;
      return { ...row, operatorId, id: row.id === 0 ? paradoxId(operatorId) : row.id };
    }) }),
  } as TrackerBacklog;
  if (Array.isArray(backlog.stageSanity)) {
    const [extras, amounts] = backlog.stageSanity;
    const keys = [...stageKeys(result), ...extras].sort();
    result.stageSanity = Object.fromEntries(keys.flatMap((id, i) => amounts[i] === null ? [] : [[id, amounts[i]]]));
  }
  return result;
}
