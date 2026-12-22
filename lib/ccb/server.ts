import fs from 'node:fs';
import path from 'node:path';
import ccbArt from '@/config/ccb-art.json';
import ccbLocalization from '@/config/ccb-localization.json';
import stageTileLegend from '@/data/stage-tile-legend.json';
import { getStageBySlug, getStageEnemyDetails, getStageGeometryFor, getStagePreviewFile, getStagePreviewStem } from '@/lib/stages/stages';
import type { TileLegend } from '@/lib/stages/stageTypes';
import { getEnemyBundles } from '@/lib/enemies/enemies';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { getAllOperators } from '@/lib/operators/operators';
import { buildPlaybackPathsFor } from '@/lib/stages/stagePlayback';
import { readMatrixArchive } from './matrixArchive';
import type { BattleplanData, BattleplanSeason, HiddenSpawn, LocalizedNames, MapDetails } from './types';

const localizedSeasons = ccbLocalization.seasons as Record<string, LocalizedNames>;
const localizedAreas = ccbLocalization.areas as Record<string, LocalizedNames>;
const localizedEnemies = ccbLocalization.enemies as Record<string, LocalizedNames>;

type Archive = { source: string; seasons: (Omit<BattleplanSeason, 'name'> & { name?: string })[] };
type Titles = Record<string, LocalizedNames & { en?: string }>;
type MapLabels = Record<string, { maps: Record<string, { name: string; area: string; stage: string }> }>;

/** Pinned browser fixtures and earlier live releases ship only the original app archive. */
export function readBattleplanArchive(): { source: string; seasons: BattleplanSeason[] } {
  const file = fs.existsSync('data/ccb-archive.json') ? 'data/ccb-archive.json' : 'config/ccb-archive.json';
  const archive: Archive = JSON.parse(fs.readFileSync(file, 'utf8'));
  const titles: Titles = fs.existsSync('data/ccb-titles.json') ? JSON.parse(fs.readFileSync('data/ccb-titles.json', 'utf8')) : {};
  const labels: MapLabels = fs.existsSync('data/ccb-map-labels.json') ? JSON.parse(fs.readFileSync('data/ccb-map-labels.json', 'utf8')) : {};
  return localizeArchive(archive, titles, labels);
}

/** The secondary English archive can label a known map but cannot supply its board. */
export function localizeArchive(archive: Archive, titles: Titles, labels: MapLabels) {
  const seasons = archive.seasons.map(season => {
    const { en, ...names } = titles[season.id] ?? {};
    return {
      ...season,
      name: en ?? season.name ?? names['zh-CN'] ?? season.id,
      names: { ...localizedSeasons[season.id], ...names },
      maps: season.maps.map(map => {
        const row = labels[season.id]?.maps[map.id];
        return row?.stage === map.stage ? { ...map, name: row.name, area: row.area } : map;
      }),
    };
  });
  return { source: archive.source, seasons };
}
const fullPreviews = new Set(ccbArt.fullStagePreviews);
const tileDescriptions: TileLegend = stageTileLegend;

/**
 * Whether this stage's conditional spawns name routes of its own route list. Until arkpedia-data's importer
 * renumbered them with the deduplicated routes (2026-12-02), they kept the level file's numbers, and some point
 * past the end of the list. One stage that does not fit means the pulled records predate the fix.
 */
export function conditionalRoutesFit(stageId: string): boolean {
  const stage = getStageBySlug(stageId);
  const routes = stage ? getStageGeometryFor(stage).geometry?.routes.length ?? 0 : 0;
  try {
    const rows = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/stage-conditional', `${stageId}.json`), 'utf8')) as { route?: number | null }[];
    return rows.every(row => typeof row.route !== 'number' || row.route < routes);
  } catch { return true; }
}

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
  // A route outside the map's list cannot be this map's: such a spawn is counted, never placed.
  const routeCount = geometry?.routes.length ?? 0;
  const hiddenPaths = buildPlaybackPathsFor(geometry, hiddenSpawns.map(row => row.route).filter(route => route >= 0 && route < routeCount));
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
      return [{ id: config.enemy_id, slug: config.slug ?? config.enemy_id, name: config.name ?? enemy?.name ?? config.enemy_id, names: localizedEnemies[config.enemy_id], icon: enemy?.icon ?? null, conditional: true, hiddenGroups: [], stats: { hp: stat('hp'), atk: stat('atk'), def: stat('def'), res: stat('res'), interval: stat('attack_interval'), aspd: stat('attack_speed') ?? 100, moveSpeed: stat('move_speed'), weight: stat('weight'), physicalTaken: 100, artsTaken: 100 } }];
    }),
    battle: { life: stage.battle?.max_life ?? null, deployment: stage.battle?.unit_limit ?? null, initialDp: stage.battle?.initial_dp ?? null, dpRecovery: stage.battle?.dp_per_second ?? null },
    enemies: Object.values(details).map(detail => {
      const enemy = enemies.find(row => row.slug === detail.slug)!;
      const config = geometry?.enemyConfigurations.find(row => row.slug === detail.slug);
      const stats = enemy.levels.find(row => row.level === detail.level)?.stats;
      return {
        id: enemy.id, slug: detail.slug, name: detail.name, names: localizedEnemies[enemy.id], icon: detail.icon,
        conditional: !mainSlugs.has(detail.slug),
        hiddenGroups: conditional.filter(row => row.enemy_id === enemy.id).flatMap(row => row.condition?.hidden_group ? [row.condition.hidden_group] : []),
        stats: { hp: detail.stats?.hp ?? null, atk: detail.stats?.atk ?? null, def: detail.stats?.def ?? null, res: detail.stats?.res ?? null, interval: detail.stats?.attackInterval ?? null, aspd: config?.overrides?.attack_speed ?? stats?.attack_speed ?? 100, moveSpeed: detail.moveSpeed, weight: config?.overrides?.weight ?? stats?.weight ?? null, physicalTaken: 100, artsTaken: 100 },
      };
    }),
  };
}

/** Build separate CCB and HCM catalogues so each route only downloads its own mode's stages while sharing operator and tile tables. */
export function buildBattleplanCatalogues({ warnMissing = false } = {}): { ccb: BattleplanData; matrix: BattleplanData } {
  const archive = readBattleplanArchive();
  const matrixArchive = readMatrixArchive();
  const allOperators = getAllOperators();
  const operators = allOperators.map(row => row.name).sort((a, b) => a.localeCompare(b));
  const operatorIcons = Object.fromEntries(allOperators.map(row => [row.name, getOperatorIconPath(row)]));
  const stageTileLegend = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/stage-tile-legend.json'), 'utf8')) as unknown;

  const seasons = [...archive.seasons].reverse().map(season => ({
    ...season,
    maps: season.maps.map(map => {
      const details = mapDetails(map.stage);
      if (warnMissing && !details) console.warn(`CCB: no stage record for ${map.stage} yet (map ${map.id})`);
      return { ...map, areaNames: localizedAreas[map.area], details };
    }),
  }));

  const matrix = [...matrixArchive.batches].sort((a, b) => a.number - b.number).map(batch => ({
    ...batch,
    stages: batch.stages.map(stage => ({ ...stage, details: mapDetails(stage.id) })),
  }));

  const hiddenSpawnsPlaced = [
    ...archive.seasons.flatMap(season => season.maps.map(map => map.stage)),
    ...matrixArchive.batches.flatMap(batch => batch.stages.map(stage => stage.id)),
  ].every(conditionalRoutesFit);

  const shared = { operators, operatorIcons, source: archive.source, hiddenSpawnsPlaced, stageTileLegend };
  return {
    ccb: { seasons, matrix: [], ...shared },
    matrix: { seasons: [], matrix, ...shared, source: matrixArchive.source },
  };
}

/** Compact server-side index written into `_ccb/manifest.json` so `/game-modes/ccb` and `/game-modes/hcm`
 *  render meaningful overview markup in SSR HTML before the interactive catalogue downloads. */
export function buildBattleplanManifestSummary(
  catalogues: { ccb: BattleplanData; matrix: BattleplanData },
): Pick<import('./types').BattleplanManifest, 'ccbSummary' | 'matrixSummary'> {
  const ccbSummary = {
    operatorCount: catalogues.ccb.operators.length,
    seasons: catalogues.ccb.seasons.map(season => {
      const permanentMap = season.maps.find(map => map.main) ?? season.maps[0];
      return {
        number: season.number,
        name: season.name,
        ...(season.names ? { names: season.names } : {}),
        permanent: permanentMap ? `${permanentMap.name} (${permanentMap.area})` : '',
        rotating: season.maps.filter(map => !map.main).map(map => map.name),
      };
    }),
  };
  const matrixSummary = {
    operatorCount: catalogues.matrix.operators.length,
    batches: catalogues.matrix.matrix.map(batch => ({
      number: batch.number,
      stages: batch.stages.map(stage => `${stage.code} ${stage.name ?? stage.originalName}`.trim()),
    })),
  };
  return { ccbSummary, matrixSummary };
}
