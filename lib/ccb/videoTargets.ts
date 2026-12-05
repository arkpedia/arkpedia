import type { BattleplanData } from './types';
import type { BattleplanVideoQuery } from './videos';
import type { VideoTarget } from '../dashboard/videoPlacements';

export interface StageVideoTarget extends VideoTarget {
  stageId: string;
  query: BattleplanVideoQuery;
}

/** Generated into the shipped manifest, so the editor can list empty stages too. */
export function stageVideoTargets(ccb: BattleplanData, hcm: BattleplanData): StageVideoTarget[] {
  return [
    ...ccb.seasons.flatMap(season => season.maps.map(map => ({
      scope: 'ccb' as const, id: 'ccb:' + season.number + ':' + map.id, label: 'CCB #' + season.number + ' · ' + season.name + ' · ' + map.name, stageId: map.id,
      query: { mode: 'ccb' as const, seasonNumber: season.number, seasonName: season.name, mapName: map.name, isMainMap: !!map.main,
        otherMapNames: season.maps.filter(other => other.id !== map.id).map(other => other.name) },
    }))),
    ...hcm.matrix.flatMap(batch => batch.stages.map(stage => ({
      scope: 'hcm' as const, id: 'hcm:' + batch.number + ':' + stage.id, label: 'HCM #' + batch.number + ' · ' + stage.code + ' · ' + (stage.name ?? stage.originalName), stageId: stage.id,
      query: { mode: 'matrix' as const, seasonNumber: batch.number, seasonName: 'Batch #' + batch.number, mapName: stage.name ?? stage.originalName, stageCode: stage.code,
        otherMapNames: batch.stages.filter(other => other.id !== stage.id).map(other => other.name ?? other.originalName),
        otherStageCodes: batch.stages.filter(other => other.id !== stage.id).map(other => other.code) },
    }))),
  ];
}
