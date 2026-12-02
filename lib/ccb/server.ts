import fs from 'node:fs';
import path from 'node:path';
import ccbArt from '@/config/ccb-art.json';
import stageTileLegend from '@/data/stage-tile-legend.json';
import { getStageBySlug, getStageEnemyDetails, getStageGeometryFor, getStagePreviewFile, getStagePreviewStem } from '@/lib/stages/stages';
import type { TileLegend } from '@/lib/stages/stageTypes';
import { getEnemyBundles } from '@/lib/enemies/enemies';
import { buildPlaybackPathsFor } from '@/lib/stages/stagePlayback';
import type { BattleplanSeason, HiddenSpawn, MapDetails } from './types';

export const archive = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'config/ccb-archive.json'), 'utf8')) as { source: string; seasons: BattleplanSeason[] };
const fullPreviews = new Set(ccbArt.fullStagePreviews);
const tileDescriptions: TileLegend = stageTileLegend;

export function mapDetails(stageId: string): MapDetails | null {
  const stage = getStageBySlug(stageId);
  if (!stage) return null;
  const geometry = getStageGeometryFor(stage).geometry;
  const details = getStageEnemyDetails(stage, geometry);
  const enemies = getEnemyBundles().flatMap(bundle => bundle.enemies);
  let conditional: { enemy?: string; enemy_id: string; count?: number; time?: number; route?: number; wave?: number; condition?: { hidden_group?: string } }[] = [];
  try { conditional = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/stage-conditional', `${stageId}.json`), 'utf8')); } catch { /* No conditional spawns. */ }
  const mainSlugs = new Set(Object.values(stage.enemies?.by_rank ?? {}).flat().map(row => row.slug));
  // The spawns a contract can switch on, with the paths they walk: the stage view plays them once their group is on.
  const hiddenSpawns: HiddenSpawn[] = conditional.flatMap(row => row.condition?.hidden_group && typeof row.route === 'number'
    ? [{ group: row.condition.hidden_group, enemy: row.enemy ?? row.enemy_id, enemy_id: row.enemy_id, count: row.count ?? 1, time: row.time ?? 0, route: row.route, wave: row.wave ?? 0 }] : []);
  const hiddenPaths = buildPlaybackPathsFor(geometry, hiddenSpawns.map(row => row.route));
  const preview = getStagePreviewFile(stage);
  const stem = getStagePreviewStem(stage);
  const fullPreview = stem ? `stages-images/${stem}-full.webp` : null;
  return {
    layout: geometry ? {
      rows: geometry.rows, cols: geometry.cols, tileGrid: geometry.tileGrid, tileLegend: geometry.tileLegend,
      tileDescriptions: Object.fromEntries(geometry.tileLegend.flatMap(({ key }) =>
        tileDescriptions[key] ? [[key, tileDescriptions[key]]] : [])),
    } : undefined,
    hiddenSpawns,
    hiddenPaths,
    preview: preview ? `/stages-images/${preview}` : null,
    fullPreview: fullPreview && fullPreviews.has(fullPreview) ? fullPreview : undefined,
    variants: (geometry?.enemyConfigurations ?? []).flatMap(config => {
      const enemy = enemies.find(row => row.id === config.enemy_id);
      const stats = enemy?.levels.find(row => row.level === config.database_level)?.stats;
      const stat = (key: string) => config.overrides?.[key] ?? (stats as unknown as Record<string, number | null> | undefined)?.[key] ?? null;
      if (!stats && !config.overrides) return [];
      return [{ id: config.enemy_id, slug: config.slug ?? config.enemy_id, name: config.name ?? enemy?.name ?? config.enemy_id, icon: enemy?.icon ?? null, conditional: true, hiddenGroups: [], stats: { hp: stat('hp'), atk: stat('atk'), def: stat('def'), res: stat('res'), interval: stat('attack_interval'), aspd: stat('attack_speed') ?? 100, moveSpeed: stat('move_speed'), weight: stat('weight'), physicalTaken: 100, artsTaken: 100 } }];
    }),
    battle: { life: stage.battle?.max_life ?? null, deployment: stage.battle?.unit_limit ?? null, initialDp: stage.battle?.initial_dp ?? null, dpRecovery: stage.battle?.dp_per_second ?? null },
    enemies: Object.values(details).map(detail => {
      const enemy = enemies.find(row => row.slug === detail.slug)!;
      const config = geometry?.enemyConfigurations.find(row => row.slug === detail.slug);
      const stats = enemy.levels.find(row => row.level === detail.level)?.stats;
      return {
        id: enemy.id, slug: detail.slug, name: detail.name, icon: detail.icon,
        conditional: !mainSlugs.has(detail.slug),
        hiddenGroups: conditional.filter(row => row.enemy_id === enemy.id).flatMap(row => row.condition?.hidden_group ? [row.condition.hidden_group] : []),
        stats: { hp: detail.stats?.hp ?? null, atk: detail.stats?.atk ?? null, def: detail.stats?.def ?? null, res: detail.stats?.res ?? null, interval: detail.stats?.attackInterval ?? null, aspd: config?.overrides?.attack_speed ?? stats?.attack_speed ?? 100, moveSpeed: detail.moveSpeed, weight: config?.overrides?.weight ?? stats?.weight ?? null, physicalTaken: 100, artsTaken: 100 },
      };
    }),
  };
}
