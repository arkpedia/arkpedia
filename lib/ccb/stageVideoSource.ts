import { loadVideoArchive } from '@/lib/music/youtubeArchiveServer';
import { isReviewedVideo, reviewedBattleplanVideos } from './reviewedVideos';
import { matchBattleplanVideos, type BattleplanVideoQuery } from './videos';

export async function stageVideoSource(stageId: string, query: BattleplanVideoQuery) {
  const reviewed = reviewedBattleplanVideos(stageId, query);
  try {
    const archive = await loadVideoArchive();
    const candidates = stageId ? archive.filter(video => !isReviewedVideo(video.videoId)) : archive;
    return { videos: matchBattleplanVideos(candidates, query, 12, reviewed), complete: true };
  } catch {
    return { videos: matchBattleplanVideos([], query, 12, reviewed), complete: false };
  }
}
