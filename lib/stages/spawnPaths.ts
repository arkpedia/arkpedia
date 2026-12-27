import type { PlaybackSpawn } from './stagePlayback';

export interface SpawnPath {
  routeIndex: number;
  number: number;
  count: number;
}

export interface SpawnGroup {
  enemy: string;
  enemyId: string | null;
  first: number;
  count: number;
  paths: SpawnPath[];
}

// buildSchedule has already ordered and expanded the guaranteed spawns. Number
// routes on first use, even if several enemies later share the same path.
export function groupSpawnPaths(spawns: readonly PlaybackSpawn[]): SpawnGroup[] {
  const numbers = new Map<number, number>();
  const groups = new Map<string, SpawnGroup>();
  const seen = new Map<string, { group: SpawnGroup; path: SpawnPath }>();
  for (const { at, enemy, enemyId, routeIndex } of spawns) {
    const id = enemyId ?? enemy;
    const key = id + '/' + routeIndex;
    let entry = seen.get(key);
    if (!entry) {
      const number = numbers.get(routeIndex) ?? numbers.size + 1;
      numbers.set(routeIndex, number);
      const row = id + '/' + at;
      const group: SpawnGroup = groups.get(row) ?? { enemy, enemyId, first: at, count: 0, paths: [] };
      const path = { routeIndex, number, count: 0 };
      group.paths.push(path);
      groups.set(row, group);
      entry = { group, path };
      seen.set(key, entry);
    }
    entry.path.count++;
    entry.group.count++;
  }
  return [...groups.values()];
}
