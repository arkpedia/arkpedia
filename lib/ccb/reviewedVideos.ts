import catalogue from '@/config/ccb-stage-videos.json';
import type { BattleplanVideoKind, BattleplanVideoMatch, BattleplanVideoQuery } from './videos';

type ReviewedClip = {
  videoId: string;
  title: string;
  channelLabel: string;
  kind: BattleplanVideoKind;
  publishedAt: string;
};
type StageVideos = { stageId: string; season: number; mode: BattleplanVideoQuery['mode']; videos: ReviewedClip[] };
const stages = catalogue as StageVideos[];
const reviewedIds = new Set(stages.flatMap(stage => stage.videos.map(clip => clip.videoId)));

/** A reviewed clip can appear only on its assigned battlefield(s), including recycled CCB sites. */
export function isReviewedVideo(videoId: string): boolean {
  return reviewedIds.has(videoId);
}

export function reviewedBattleplanVideos(stageId: string, query: BattleplanVideoQuery): BattleplanVideoMatch[] {
  const stage = stages.find(stage => stage.stageId === stageId && stage.season === query.seasonNumber && stage.mode === query.mode);
  return (stage?.videos ?? []).map(clip => ({
    kind: clip.kind,
    relevanceLabel: query.mode === 'matrix' ? `HCM · ${query.stageCode || query.mapName}` : query.mapName,
    score: 10,
    video: {
      videoId: clip.videoId, title: clip.title, channelLabel: clip.channelLabel,
      publishedAt: clip.publishedAt, thumbnail: `https://i.ytimg.com/vi/${clip.videoId}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${clip.videoId}`,
      isLivestream: false, liveStatus: 'none', archived: true,
    },
  }));
}
