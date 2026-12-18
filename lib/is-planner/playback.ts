import type { StageDetailData } from '@/components/stages/StageDetailPanel';
import type { GeometryWaveSpawn } from '@/lib/stages/stageTypes';
import type { Variant } from './stageTypes';
import type { enemyStats } from './stages';

type Spawn = GeometryWaveSpawn & { enemy_id?: string };
interface ExpeditionWaves {
  rows: (Spawn & { group: string; wave: number; route: number })[];
  paths: StageDetailData['playbackPaths'];
}

// Resolve groups and enemy swaps from the same runes as the roster. Never
// synthesize a route or substitute a random pack when a fixed path is unknown.
export function expeditionPlayback(detail: StageDetailData & { expedition?: ExpeditionWaves },
  variant: Variant, roster: ReturnType<typeof enemyStats>['enemies'], emergency: boolean) {
  const { geometry, expedition } = detail;
  const mode = emergency ? 'emergency' : 'normal';
  const swaps = variant.replacements?.[mode];
  const enabled = new Set(variant.enabledGroups?.[mode]);
  const fixed = roster.filter(row => !row.condition);
  const total = fixed.reduce((sum, row) => sum + row.count, 0);
  const byId = new Map(fixed.map(row => [row.id, row]));
  const remaining = new Map(fixed.map(row => [row.id, row.count]));
  const paths: StageDetailData['playbackPaths'] = {};
  let timed = 0;
  function resolve(spawn: Spawn, available: typeof paths, group?: string): Spawn[] {
    if (!spawn.enemy_id || spawn.route == null || !available[spawn.route]) return [];
    const id = swaps?.[spawn.enemy_id] ?? spawn.enemy_id;
    const row = byId.get(id);
    if (!row) return [];
    if (group && !enabled.has(group) && !(row.reinforcement && (group === 'reforge' || group === 'extra_enemy'))) return [];
    const count = spawn.count || 1;
    const left = remaining.get(id) ?? 0;
    if (left < count) return [];
    remaining.set(id, left - count);
    paths[spawn.route] = available[spawn.route];
    timed += count;
    return [{ ...spawn, enemy_id: id, enemy: row.name }];
  }
  const waves = geometry?.waves.map(wave => ({ ...wave,
    spawns: wave.spawns.flatMap(spawn => resolve(spawn, detail.playbackPaths)),
  }));
  if (expedition && waves) {
    for (const row of expedition.rows) {
      waves[row.wave]?.spawns.push(...resolve(row, expedition.paths, row.group));
    }
  }

  // Some Emergency replacements only exist in the run data. The embedded
  // player reads the marker art, rank and speed. Stats stay in the IS table.
  const enemyDetails: StageDetailData['enemyDetails'] = {};
  for (const row of fixed) {
    const slug = row.slug || row.id;
    enemyDetails[row.id] = {
      slug, name: row.name, rank: row.rank, moveSpeed: row.modified.move_speed,
      icon: row.icon ?? detail.enemyDetails[slug]?.icon ?? null,
      level: row.level, levelAssumed: false, levelCount: 0, stats: null, statsOverridden: false,
      race: null, movement: null, attackPosition: null, damageType: [], flavourText: null, abilities: [],
    };
  }
  const stage = { ...detail.stage, enemies: { total, by_rank: {} } };
  return { timed, total, data: { ...detail, stage, enemyDetails, playbackPaths: paths,
    geometry: geometry && waves ? { ...geometry, waves } : geometry,
    ...(emergency && detail.emergency && { fullPreviewFile: undefined, previewFile: detail.emergency.render }),
  } };
}
