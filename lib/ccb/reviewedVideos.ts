import catalogue from '@/config/ccb-stage-videos.json';
import channels from '@/config/ccb-video-channels.json';
import { formatSeconds } from '@/lib/ui/formatSeconds';
import type { BattleplanVideoKind, BattleplanVideoMatch, BattleplanVideoQuery } from './videos';

type ReviewedClip = {
  videoId: string;
  title: string;
  channelLabel: keyof typeof channels;
  guidanceLanguage?: string;
  kind: BattleplanVideoKind;
  publishedAt: string;
  /** First move of this stage's verified run in a multi-stage video. */
  startSeconds?: number;
};
type StageVideos = { stageId: string; season: number; mode: BattleplanVideoQuery['mode']; videos: ReviewedClip[] };
const stages = catalogue as StageVideos[];
const reviewedIds = new Set(stages.flatMap(stage => stage.videos.map(clip => clip.videoId)));

/** A reviewed clip can appear only on its assigned battlefield(s), including recycled CCB sites. */
export function isReviewedVideo(videoId: string): boolean {
  return reviewedIds.has(videoId);
}

function chapterTime(start: number): string {
  const hours = Math.floor(start / 3600);
  return hours ? `${hours}:${formatSeconds(start % 3600).padStart(5, '0')}` : formatSeconds(start);
}

export function reviewedBattleplanVideos(stageId: string, query: BattleplanVideoQuery): BattleplanVideoMatch[] {
  const stage = stages.find(stage => stage.stageId === stageId && stage.season === query.seasonNumber && stage.mode === query.mode);
  const label = query.mode === 'matrix' ? `HCM · ${query.stageCode || query.mapName}` : query.mapName;
  return (stage?.videos ?? []).map(clip => ({
    kind: clip.kind,
    channelId: channels[clip.channelLabel],
    guidanceLanguage: clip.guidanceLanguage,
    relevanceLabel: clip.startSeconds ? `${label} · Starts at ${chapterTime(clip.startSeconds)}` : label,
    score: 10,
    video: {
      videoId: clip.videoId, title: clip.title, channelLabel: clip.channelLabel,
      publishedAt: clip.publishedAt, thumbnail: `https://i.ytimg.com/vi/${clip.videoId}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${clip.videoId}${clip.startSeconds ? `&t=${clip.startSeconds}s` : ''}`,
      isLivestream: false, liveStatus: 'none', archived: true,
    },
  }));
}
