import { baseSelection, toggleIndicator, type MatrixBatch } from './matrix';
import { toggleContract } from './modifiers';
import type { BattleplanMap, BattleplanSeason, MapDetails } from './types';

export type WorkspaceMap = Pick<BattleplanMap, 'id' | 'main' | 'groups'> & { details?: MapDetails | null };

export type WorkspaceSeason<M extends WorkspaceMap = WorkspaceMap> = Pick<BattleplanSeason, 'id'> & {
  maps: readonly M[];
};

const keysFor = (matrixMode: boolean) => matrixMode
  ? { season: 'batch', map: 'stage', selected: 'indicators' }
  : { season: 'season', map: 'map', selected: 'risks' };

const sameSelection = (left: readonly string[], right: readonly string[]) => {
  const a = [...new Set(left)].sort();
  const b = [...new Set(right)].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
};

export function defaultBattleplanTarget<S extends WorkspaceSeason>(seasons: readonly S[]) {
  const season = seasons.find(row => row.maps.some(site => site.main && site.details)) ?? seasons[0];
  const map = defaultSeasonMap(season);
  return { season, map };
}

export function defaultSeasonMap<M extends Pick<BattleplanMap, 'id' | 'main'>>(
  season: { maps: readonly M[] } | undefined,
): M | undefined {
  return season?.maps.find(row => row.main) ?? season?.maps[0];
}

export function parseBattleplanUrl(
  search: string,
  seasons: readonly WorkspaceSeason[],
  matrixMode: boolean,
  matrix: readonly Pick<MatrixBatch, 'id' | 'stages'>[],
): { seasonId: string; mapId: string; selections: Record<string, string[]> } {
  const fallback = defaultBattleplanTarget(seasons);
  if (!fallback.season || !fallback.map) return { seasonId: '', mapId: '', selections: {} };

  const params = new URLSearchParams(search);
  const keys = keysFor(matrixMode);
  const season = seasons.find(row => row.id === params.get(keys.season)) ?? fallback.season;
  const map = season.maps.find(row => row.id === params.get(keys.map)) ?? defaultSeasonMap(season);
  if (!map) return { seasonId: season.id, mapId: '', selections: {} };

  const rawSelected = params.get(keys.selected);
  if (!rawSelected) return { seasonId: season.id, mapId: map.id, selections: {} };

  const tokens = rawSelected.split(',').map(token => token.trim()).filter(Boolean);
  if (matrixMode) {
    const stage = matrix.find(row => row.id === season.id)?.stages.find(row => row.id === map.id);
    if (!stage) return { seasonId: season.id, mapId: map.id, selections: {} };
    const initial = baseSelection(stage);
    let parsed = [...initial];
    for (const token of tokens) {
      const indicator = stage.indicators.find(item => item.id === token);
      if (indicator && !parsed.includes(token)) parsed = toggleIndicator(stage, parsed, token);
    }
    return {
      seasonId: season.id,
      mapId: map.id,
      selections: sameSelection(parsed, initial) ? {} : { [`${season.id}/${map.id}`]: parsed },
    };
  }

  const all = map.groups.flatMap(group => group.contracts);
  let parsed: string[] = [];
  for (const token of tokens) {
    const contract = all.find(item => item.id === token);
    if (contract && !parsed.includes(contract.id)) parsed = toggleContract(parsed, contract, all);
  }
  return {
    seasonId: season.id,
    mapId: map.id,
    selections: parsed.length ? { [`${season.id}/${map.id}`]: parsed } : {},
  };
}

export function buildBattleplanSearch({
  currentSearch,
  seasonId,
  mapId,
  selected,
  defaultSeasonId,
  seasonDefaultMapId,
  defaultSelected,
  matrixMode,
}: {
  currentSearch: string;
  seasonId: string;
  mapId: string;
  selected: readonly string[];
  defaultSeasonId: string;
  seasonDefaultMapId: string;
  defaultSelected: readonly string[];
  matrixMode: boolean;
}): string {
  const params = new URLSearchParams(currentSearch);
  const keys = keysFor(matrixMode);
  params.delete(keys.season);
  params.delete(keys.map);
  params.delete(keys.selected);

  if (seasonId && seasonId !== defaultSeasonId) params.set(keys.season, seasonId);
  if (mapId && mapId !== seasonDefaultMapId) params.set(keys.map, mapId);
  if (!sameSelection(selected, defaultSelected)) params.set(keys.selected, [...new Set(selected)].join(','));

  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}
