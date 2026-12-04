import type { YouTubeVideo } from '@/lib/music/youtube';
import { discoveryVideoTopic } from '@/lib/music/youtubeDiscovery';
import { normalizeVideoText } from '@/lib/music/youtubeRelevance';

export type BattleplanVideoKind = 'guides' | 'clears';

export interface BattleplanVideoMatch {
  video: YouTubeVideo;
  kind: BattleplanVideoKind;
  relevanceLabel: string;
  score: number;
}

export interface BattleplanVideoQuery {
  mode: 'ccb' | 'matrix';
  seasonNumber: number;
  seasonName?: string;
  mapName: string;
  stageCode?: string;
}

const CCB_GENERAL = /\b(?:ccb|cc\s*b|cc\s*#?\s*\d+|contingency\s+contract|battleplan|risk\s*\d+|max\s*risk)\b|危机合约|合約/i;
const HCM_GENERAL = /\b(?:hcm|holographic\s+combat\s+matrix|combat\s+matrix)\b|全息作战矩阵|全息矩阵/i;
const GUIDE_HINT = /\b(?:guide|walkthrough|afk|low\s*rarity|strategy|tutorial|breakdown|how\s+to)\b|攻略|作业|教学/i;
const CLEAR_HINT = /\b(?:clear|risk\s*\d+|max\s*risk|trimmed|medal|run|solo|duo|trio|squad|knights|score\s*\d+)\b|高难|满配|镀层|通关/i;

function classifyKind(video: YouTubeVideo): BattleplanVideoKind | null {
  const topic = discoveryVideoTopic(video);
  if (topic === 'guides') return 'guides';
  if (topic === 'clears') return 'clears';
  const haystack = `${video.title} ${video.description ?? ''}`;
  if (GUIDE_HINT.test(haystack)) return 'guides';
  if (CLEAR_HINT.test(haystack)) return 'clears';
  return null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchBattleplanVideos(
  videos: readonly YouTubeVideo[],
  query: BattleplanVideoQuery,
  limit = 12,
): BattleplanVideoMatch[] {
  const normalizedMap = normalizeVideoText(query.mapName);
  const normalizedSeason = normalizeVideoText(query.seasonName ?? '');
  const stageCodeRegex = query.stageCode
    ? new RegExp(`\\b${escapeRegExp(query.stageCode.trim()).replace(/[- ]+/g, '[-\\s]+')}\\b`, 'i')
    : null;
  const seasonNumRegex = query.mode === 'ccb' && query.seasonNumber > 0
    ? new RegExp(`\\b(?:ccb|cc|battleplan)\\s*#?\\s*${query.seasonNumber}\\b`, 'i')
    : query.mode === 'matrix' && query.seasonNumber > 0
      ? new RegExp(`\\b(?:hcm|matrix|batch)\\s*#?\\s*${query.seasonNumber}\\b`, 'i')
      : null;

  const unique = new Map<string, BattleplanVideoMatch>();

  for (const video of videos) {
    if (unique.has(video.videoId)) continue;
    const kind = classifyKind(video);
    if (!kind) continue;

    const title = video.title;
    const normalizedTitle = ` ${normalizeVideoText(title)} `;
    const modeMatch = query.mode === 'ccb' ? CCB_GENERAL.test(title) : HCM_GENERAL.test(title);
    const mapMatch = normalizedMap.length >= 4 && normalizedTitle.includes(` ${normalizedMap} `);
    const seasonNameMatch = normalizedSeason.length >= 4 && normalizedTitle.includes(` ${normalizedSeason} `);
    const seasonNumMatch = seasonNumRegex ? seasonNumRegex.test(title) : false;
    const stageMatch = stageCodeRegex ? stageCodeRegex.test(title) : false;

    let score = 0;
    let relevanceLabel = '';

    if (query.mode === 'matrix') {
      if (stageMatch && modeMatch) {
        score = 6;
        relevanceLabel = `HCM · ${query.stageCode}`;
      } else if (mapMatch && modeMatch) {
        score = 5;
        relevanceLabel = `HCM · ${query.mapName}`;
      } else if (seasonNumMatch) {
        score = 3;
        relevanceLabel = `HCM Batch #${query.seasonNumber}`;
      } else if (modeMatch) {
        score = 2;
        relevanceLabel = 'Holographic Combat Matrix';
      }
    } else {
      if (mapMatch) {
        score = modeMatch || seasonNumMatch ? 6 : 5;
        relevanceLabel = query.mapName;
      } else if (seasonNumMatch || seasonNameMatch) {
        score = 4;
        relevanceLabel = `CCB #${query.seasonNumber}`;
      } else if (modeMatch) {
        score = 2;
        relevanceLabel = 'Contingency Contract';
      }
    }

    if (score > 0) {
      unique.set(video.videoId, { video, kind, relevanceLabel, score });
    }
  }

  return [...unique.values()]
    .sort(
      (a, b) =>
        b.score - a.score ||
        (Date.parse(b.video.publishedAt) || 0) - (Date.parse(a.video.publishedAt) || 0) ||
        a.video.videoId.localeCompare(b.video.videoId),
    )
    .slice(0, limit);
}

export function buildYouTubeSearchUrl(query: BattleplanVideoQuery): string {
  const terms = query.mode === 'matrix'
    ? ['Arknights', 'Holographic Combat Matrix', query.stageCode || query.mapName, 'clear guide']
    : ['Arknights', `CCB ${query.seasonNumber}`, query.mapName, 'clear guide'];
  const params = new URLSearchParams({ search_query: terms.filter(Boolean).join(' ') });
  return `https://www.youtube.com/results?${params.toString()}`;
}
