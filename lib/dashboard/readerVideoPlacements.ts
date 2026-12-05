import { selectStageRecommendations, type BattleplanVideoKind, type BattleplanVideoMatch, type BattleplanVideoQuery } from '../ccb/videos';
import type { EventVideo } from '../events/eventVideos';
import type { YouTubeVideo } from '../music/youtube';
import type { VideoTopic } from '../music/youtubeDiscovery';
import { applyVideoEdits, videoWatchUrl, type VideoValue } from './videoPlacements';
import { readerVideoEdits } from './videoPlacementStore';

function youtubePlacement(value: VideoValue, source?: YouTubeVideo): YouTubeVideo {
  return {
    publishedAt: '', isLivestream: false, liveStatus: 'none',
    thumbnail: `https://i.ytimg.com/vi/${value.videoId}/hqdefault.jpg`,
    ...source, ...(!source && { manuallyAdded: true as const }),
    videoId: value.videoId, title: value.title, channelLabel: value.creator,
    url: videoWatchUrl(value), startSeconds: value.startSeconds,
  };
}

export async function placedCommunityVideos(videos: YouTubeVideo[]): Promise<YouTubeVideo[]> {
  return applyVideoEdits(videos, await readerVideoEdits('community'), v => v.videoId, (value, source) => ({
    ...youtubePlacement(value, source), placementTopic: value.kind as VideoTopic,
  }));
}

export async function placedStageVideos(videos: BattleplanVideoMatch[], stageId: string, query: BattleplanVideoQuery) {
  if (!stageId) return videos;
  const matrix = query.mode === 'matrix';
  const target = `${matrix ? 'hcm' : 'ccb'}:${query.seasonNumber}:${stageId}`;
  const label = matrix ? `HCM · ${query.stageCode || query.mapName}` : query.mapName;
  const edits = await readerVideoEdits(target);
  if (!edits.length) return videos;
  const merged = applyVideoEdits(videos, edits, row => row.video.videoId, (value, source) => ({
    score: 10, ...source, video: youtubePlacement(value, source?.video), kind: value.kind as BattleplanVideoKind,
    relevanceLabel: label,
  }));
  return selectStageRecommendations(merged, merged.length);
}

export async function placedEventVideos(videos: EventVideo[], name: string) {
  return applyVideoEdits(videos, await readerVideoEdits('event:' + name),
    video => video.platform === 'bilibili' || video.bvid ? 'bilibili:' + video.videoId : video.videoId,
    (value, source) => ({
      published: '', ...source, ...(!source && { manuallyAdded: true as const }),
      videoId: value.videoId, title: value.title, creator: value.creator,
      kind: value.kind as EventVideo['kind'], url: videoWatchUrl(value), startSeconds: value.startSeconds,
    }));
}
