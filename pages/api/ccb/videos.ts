import type { NextApiRequest, NextApiResponse } from 'next';
import { loadVideoArchive } from '@/lib/music/youtubeArchiveServer';
import { reviewedBattleplanVideos, isReviewedVideo } from '@/lib/ccb/reviewedVideos';
import { matchBattleplanVideos, type BattleplanVideoQuery, type BattleplanVideoMatch } from '@/lib/ccb/videos';

interface VideosResponse {
  videos: BattleplanVideoMatch[];
}

function queryString(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<VideosResponse | { error: string }>) {
  if (req.method === 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(200).end();
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const mode = queryString(req.query.mode) === 'matrix' ? 'matrix' : 'ccb';
  const seasonRaw = Number.parseInt(queryString(req.query.season), 10);
  const seasonNumber = Number.isFinite(seasonRaw) && seasonRaw > 0 ? seasonRaw : 0;
  const seasonName = queryString(req.query.seasonName).slice(0, 120);
  const mapName = queryString(req.query.map).slice(0, 120);
  const stageCode = queryString(req.query.code).slice(0, 40);
  const mainRaw = queryString(req.query.main);
  const isMainMap = mainRaw === '1' ? true : mainRaw === '0' ? false : undefined;
  const otherMapNames = queryString(req.query.otherMaps)
    .split('|')
    .map(name => name.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 12);
  const otherStageCodes = queryString(req.query.otherCodes)
    .split('|')
    .map(code => code.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);

  if (!mapName && !stageCode && !seasonNumber) {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
    return res.status(200).json({ videos: [] });
  }

  const query: BattleplanVideoQuery = {
    mode, seasonNumber, mapName, seasonName: seasonName || undefined,
    stageCode: stageCode || undefined, isMainMap, otherMapNames, otherStageCodes,
  };
  const stageId = queryString(req.query.stageId);
  const reviewed = reviewedBattleplanVideos(stageId, query);
  try {
    const archive = await loadVideoArchive();
    const candidates = stageId ? archive.filter(video => !isReviewedVideo(video.videoId)) : archive;
    const discovered = matchBattleplanVideos(candidates, query, 12 - reviewed.length);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
    return res.status(200).json({ videos: [...reviewed, ...discovered] });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ videos: reviewed });
  }
}
