import type { YouTubeVideo } from '@/lib/music/youtube';
import { discoveryVideoTopic } from '@/lib/music/youtubeDiscovery';
import { normalizeVideoText } from '@/lib/music/youtubeRelevance';

export type BattleplanVideoKind = 'guides' | 'clears';

export interface BattleplanVideoMatch {
  video: YouTubeVideo;
  kind: BattleplanVideoKind;
  channelId?: string;
  /** Verified language of spoken or written strategy. Omitted when unverified. */
  guidanceLanguage?: string;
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

// The discovery archive stores channel labels from the trusted creator registry.
// Reviewed clips have YouTube channel IDs, which take precedence over display names.
const preferredChannels = new Map([
  ['KyoStinV', 'UCWwuijyo4x78iXup5hOvkbw'],
  ['Eckogen', 'UCdZ_vbPUXSCg1p2nHeFad3Q'],
]);
const preferredIds = new Set(preferredChannels.values());

function englishFirst(a: BattleplanVideoMatch, b: BattleplanVideoMatch) {
  return Number(b.guidanceLanguage === 'en') - Number(a.guidanceLanguage === 'en');
}

export function selectStageRecommendations(matches: BattleplanVideoMatch[], limit: number) {
  // Within the verified English group, lead with instructional guides.
  // Other ties retain the existing stage relevance order.
  const ordered = matches.sort((a, b) => englishFirst(a, b) ||
    (a.guidanceLanguage === 'en' && b.guidanceLanguage === 'en'
      ? Number(b.kind === 'guides') - Number(a.kind === 'guides') : 0));
  const featured = new Map<string, BattleplanVideoMatch>();
  for (const match of ordered) {
    const id = match.channelId ?? (match.video.manuallyAdded ? undefined : preferredChannels.get(match.video.channelLabel));
    if (!id || !preferredIds.has(id)) continue;
    const previous = featured.get(id);
    // ordered already puts this creator's English guidance first. A guide wins
    // over its clear only within that same language tier.
    if (!previous || (englishFirst(previous, match) === 0 && previous.kind === 'clears' && match.kind === 'guides')) {
      featured.set(id, match);
    }
  }
  // Reserve one place per available preferred creator before applying the display limit.
  // Sorting the selection by language keeps an unverified archive pick below English guidance.
  const picks = new Set(featured.values());
  return [...picks, ...ordered.filter(match => !picks.has(match))].slice(0, limit).sort(englishFirst);
}

export function matchBattleplanVideos(
  videos: readonly YouTubeVideo[],
  query: BattleplanVideoQuery,
  limit = 12,
  reviewed: readonly BattleplanVideoMatch[] = [],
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

  const discovered = [...unique.values()].sort(
      (a, b) =>
        b.score - a.score ||
        (Date.parse(b.video.publishedAt) || 0) - (Date.parse(a.video.publishedAt) || 0) ||
        a.video.videoId.localeCompare(b.video.videoId),
    );
  return selectStageRecommendations([...reviewed, ...discovered], limit);
}

export function buildYouTubeSearchUrl(query: BattleplanVideoQuery): string {
  const terms = query.mode === 'matrix'
    ? ['Arknights', 'Holographic Combat Matrix', query.stageCode || query.mapName, 'clear guide']
    : ['Arknights', `CCB ${query.seasonNumber}`, query.mapName, 'clear guide'];
  const params = new URLSearchParams({ search_query: terms.filter(Boolean).join(' ') });
  return `https://www.youtube.com/results?${params.toString()}`;
}
