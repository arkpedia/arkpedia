import type { YouTubeVideo } from './youtube';

export interface VideoSubject {
  name: string;
  aliases: string[];
  until: number;
  stagePrefixes?: string[];
  soleSkinModelAliases?: string[];
  /** The record the subject is, for a name in the reader's language: an event's site name
   *  ("[Rerun] A Flurry to the Flame Rerun"), an operator's, or an outfit's skin id. Absent in a
   *  release compiled before it existed, and the English name stands. */
  key?: string;
  /** An outfit's operator. */
  model?: string;
}
export interface VideoDiscoveryContext {
  events: VideoSubject[];
  operators: VideoSubject[];
  skins: VideoSubject[];
}
export const EMPTY_VIDEO_CONTEXT: VideoDiscoveryContext = { events: [], operators: [], skins: [] };

export const normalizeVideoText = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[’'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function mentionsVideoSubject(title: string, aliases: string[]): boolean {
  const normalized = ` ${normalizeVideoText(title)} `;
  return aliases.some(alias => normalizeVideoText(alias).length >= 3
    && normalized.includes(` ${normalizeVideoText(alias)} `));
}

/** Why a video is current. `label` is the English line; `say` is the same reason in parts, for
 *  a surface that says it in the reader's language. */
export interface VideoRelevance { score: number; label: string; say?: { kind: 'event' | 'outfit' | 'operator'; name: string; key?: string; model?: string } }

/**
 * The name in a relevance reason, in the reader's language: looked up by the record the subject
 * is (never by the shortened English label, which no table holds), English for anything the
 * lookups do not name or a reason from a release that carried no record.
 */
export function officialRelevanceName(say: NonNullable<VideoRelevance['say']>, official: {
  event: (key: string) => string | null | undefined;
  operator: (name: string) => string | null | undefined;
  outfit: (skinId: string | undefined) => string | null | undefined;
}): string {
  if (say.kind === 'event') return (say.key && official.event(say.key)) || say.name;
  if (say.kind === 'operator') return official.operator(say.name) || say.name;
  // "Model · Outfit": each half in its own name.
  const prefix = say.model ? `${say.model} · ` : null;
  if (!say.model || !prefix || !say.name.startsWith(prefix)) return say.name;
  return `${official.operator(say.model) || say.model} · ${official.outfit(say.key) || say.name.slice(prefix.length)}`;
}

/** Titles and explicit indexed-guide associations only. In particular, a skin
 * showcase must name the available outfit, not merely the same operator. */
export function currentVideoRelevance(video: YouTubeVideo, context: VideoDiscoveryContext, now: number): VideoRelevance {
  for (const event of context.events.filter(subject => now < subject.until)) {
    const stageMatch = (event.stagePrefixes ?? []).some(prefix =>
      new RegExp(`\\b${prefix}[- ](?:EX[- ]|S[- ]|TR[- ])?\\d+\\b`, 'i').test(video.title));
    const guide = stageMatch || /\b(guide|clear|afk|walkthrough)\b|攻略|공략/i.test(video.title);
    if (guide && (stageMatch || mentionsVideoSubject(video.title, event.aliases))) return { score: 3, label: `Current event · ${event.name}`, say: { kind: 'event', name: event.name, key: event.key } };
  }
  const skinVideo = /\b(skin|outfit|costume|live\s?2d|l2d)\b|皮肤|スキン|스킨/i.test(video.title);
  if (skinVideo) {
    for (const skin of context.skins.filter(subject => now < subject.until)) {
      if (mentionsVideoSubject(video.title, skin.aliases) || mentionsVideoSubject(video.title, skin.soleSkinModelAliases ?? [])) return { score: 1, label: `Outfit available · ${skin.name}`, say: { kind: 'outfit', name: skin.name, key: skin.key, model: skin.model } };
    }
    return { score: 0, label: '' };
  }
  for (const operator of context.operators.filter(subject => now < subject.until)) {
    if ((video.operatorNames ?? []).includes(operator.name)
      || (/\b(analysis|review|guide|showcase|should you|skills?|s[123])\b/i.test(video.title)
        && mentionsVideoSubject(video.title, operator.aliases))) return { score: 2, label: `Available now · ${operator.name}`, say: { kind: 'operator', name: operator.name } };
  }
  return { score: 0, label: '' };
}

export function rankDiscoveryVideos(videos: YouTubeVideo[], context: VideoDiscoveryContext, now: number): YouTubeVideo[] {
  const unique = new Map<string, YouTubeVideo>();
  for (const video of videos) {
    const latest = unique.get(video.videoId);
    // The first (live-feed) copy owns the displayed metadata. An older archive
    // answer must not reclassify a title/description the creator has since edited.
    const { classifiedTopic: archivedTopic, ...archived } = video;
    const classifiedTopic = latest?.classifiedTopic ?? (latest && latest.title === video.title
      && latest.channelLabel === video.channelLabel && (latest.description ?? '').slice(0, 2000) === (video.description ?? '').slice(0, 2000)
      ? archivedTopic : undefined);
    const placementOrder = latest?.placementOrder ?? video.placementOrder;
    unique.set(video.videoId, latest ? { ...archived, ...latest,
      operatorNames: [...new Set([...(latest.operatorNames ?? []), ...(video.operatorNames ?? [])])],
      ...(latest.topicHint || video.topicHint ? { topicHint: latest.topicHint ?? video.topicHint } : {}),
      ...(classifiedTopic ? { classifiedTopic } : {}),
      ...(placementOrder !== undefined ? { placementOrder } : {}),
    } : video);
  }
  return [...unique.values()]
    .sort((a, b) => {
      const orderCompare = (a.placementOrder ?? Infinity) - (b.placementOrder ?? Infinity);
      return (Number.isNaN(orderCompare) ? 0 : orderCompare)
        || Number(!!b.manuallyAdded) - Number(!!a.manuallyAdded)
        || currentVideoRelevance(b, context, now).score - currentVideoRelevance(a, context, now).score
        || (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0) || a.videoId.localeCompare(b.videoId);
    });
}
