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
  isMainMap?: boolean;
  otherMapNames?: readonly string[];
  otherStageCodes?: readonly string[];
}

const CCB_GENERAL = /\b(?:ccb|cc\s*b|cc\s*#?\s*[1-9]\d?|contingency\s+contract|battleplan|risk\s*\d+|max\s*risk)\b|危机合约|合約/i;
const HCM_GENERAL = /\b(?:hcm|holographic\s+combat\s+matrix|combat\s+matrix)\b|全息作战矩阵|全息矩阵/i;
const GUIDE_HINT = /\b(?:guide|walkthrough|afk|low\s*rarity|strategy|tutorial|breakdown|how\s+to)\b|攻略|作业|教学/i;
const CLEAR_HINT = /\b(?:clear|risk\s*\d+|max\s*risk|trimmed|medal|run|solo|duo|trio|squad|knights|score\s*\d+)\b|高难|满配|镀层|通关/i;
const CCB_SEASON_MENTION = /\b(?:ccb|cc\s*b|cc|battleplan)\s*#?\s*([1-9]\d?)\b(?!-\d)|(?:危机合约|危機契約)\s*#?\s*([1-9]\d?)(?!\d|-\d)/gi;
const HCM_BATCH_MENTION = /\b(?:(?:hcm|matrix)\s*#\s*|batch\s*#?\s*)([1-9]\d?)\b(?!-\d)/gi;
const ROTATING_MAP_HINT = /\b(?:rotating|daily)\s+(?:map|site|stage)\b|轮换图|日替/i;

// On the five archived Battleplans every rotating site tops out at 470 or below.
// Only a permanent site can support a 600+ score (the contract-board test checks this).
const MAIN_SITE_SCORE = /\b(?:[6-9]\d{2}\s*(?:points|score)|(?:risk|score|rating|difficulty|cc)\s*[6-9]\d{2})\b|(?<!\d)[6-9]\d{2}分/i;

function extractMentionedNumbers(title: string, mode: 'ccb' | 'matrix'): Set<number> {
  const regex = mode === 'ccb' ? CCB_SEASON_MENTION : HCM_BATCH_MENTION;
  regex.lastIndex = 0;
  const out = new Set<number>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(title)) !== null) {
    const raw = match[1] ?? match[2];
    if (!raw) continue;
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n)) out.add(n);
  }
  return out;
}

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
  const shortSeason = normalizedSeason.replace(/^(?:battleplan|operation)\s+/, '').trim();
  const stageCodeRegex = query.stageCode
    ? new RegExp(`\\b${escapeRegExp(query.stageCode.trim()).replace(/[- ]+/g, '[-\\s]+')}\\b`, 'i')
    : null;
  const otherNormalizedMaps = (query.otherMapNames ?? [])
    .map(name => normalizeVideoText(name))
    .filter(name => name.length >= 4 && name !== normalizedMap);
  const currentStageCode = query.stageCode?.trim().toLowerCase() ?? '';
  const otherStageCodeRegexes = (query.otherStageCodes ?? [])
    .map(code => code.trim())
    .filter(code => code.length >= 2 && code.toLowerCase() !== currentStageCode)
    .map(code => new RegExp(`\\b${escapeRegExp(code).replace(/[- ]+/g, '[-\\s]+')}\\b`, 'i'));

  const unique = new Map<string, BattleplanVideoMatch>();

  for (const video of videos) {
    if (unique.has(video.videoId)) continue;
    const kind = classifyKind(video);
    if (!kind) continue;

    const title = video.title;
    const normalizedTitle = ` ${normalizeVideoText(title)} `;
    const modeMatch = query.mode === 'ccb' ? CCB_GENERAL.test(title) : HCM_GENERAL.test(title);
    const mapMatch = normalizedMap.length >= 4 && normalizedTitle.includes(` ${normalizedMap} `);
    const mentionedNumbers = extractMentionedNumbers(title, query.mode);
    const seasonNumMatch = query.seasonNumber > 0 && mentionedNumbers.has(query.seasonNumber);
    const conflictingSeason = query.seasonNumber > 0 && mentionedNumbers.size > 0 && !seasonNumMatch;
    if (conflictingSeason) continue;

    const seasonNameMatch =
      (normalizedSeason.length >= 4 && normalizedTitle.includes(` ${normalizedSeason} `)) ||
      (shortSeason.length >= 6 && (modeMatch || seasonNumMatch) && normalizedTitle.includes(` ${shortSeason} `));
    const stageMatch = stageCodeRegex ? stageCodeRegex.test(title) : false;
    const otherMapMatch = otherNormalizedMaps.some(name => normalizedTitle.includes(` ${name} `));
    const otherStageMatch = otherStageCodeRegexes.some(regex => regex.test(title));

    let score = 0;
    let relevanceLabel = '';

    if (query.mode === 'matrix') {
      if (otherMapMatch || otherStageMatch) continue;
      if (stageMatch && modeMatch) {
        score = 6;
        relevanceLabel = `HCM · ${query.stageCode}`;
      } else if (mapMatch && modeMatch) {
        score = 5;
        relevanceLabel = `HCM · ${query.mapName}`;
      }
    } else {
      if (otherMapMatch) continue;
      if (mapMatch && (seasonNumMatch || seasonNameMatch || (query.isMainMap && modeMatch))) {
        score = seasonNumMatch ? 7 : modeMatch ? 6 : 5;
        relevanceLabel = query.mapName;
      } else if (
        !ROTATING_MAP_HINT.test(title) &&
        query.isMainMap === true &&
        query.seasonNumber >= 1 && query.seasonNumber <= 5 && MAIN_SITE_SCORE.test(title) &&
        (seasonNumMatch || seasonNameMatch)
      ) {
        score = 4;
        relevanceLabel = `CCB #${query.seasonNumber}`;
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
