import { useMemo } from 'react';
import { useReleaseTable } from '../content/context';
import { sceneImage, type StoryJourney } from './nativeStory';
import { linkedNpcArchive } from './storySpeakerLinks';
import { useSnapshot } from './nativeStoryHooks';

export interface NpcProfile {
  source: 'handbook' | 'enemy' | 'event';
  sourceId: string;
  title: string;
  text: string;
}

export interface NpcEntry {
  id: string;
  name: string;
  icon: string;
  /** Pinned AVG files, Arkpedia illustrations or verified alternate renditions. Never use a face icon here. */
  art: string[];
  artSpoiler?: true;
  journeys: StoryJourney[];
  lines: number;
  aliases?: string[];
  peopleId?: string;
  speakerIds?: string[];
  profile?: NpcProfile;
}

export interface NpcArchive {
  revision: string;
  artRevision: string;
  entries: NpcEntry[];
}

type Snapshot = NpcArchive | null | undefined;
const sha = /^[a-f0-9]{40}$/;
const alternateSources = [
  [/^https:\/\/raw\.githubusercontent\.com\/fexli\/ArknightsResource\/[a-f0-9]{40}\/avgs\/npcs\/avg_npc_[a-z0-9_]+\.png$/, 'fexli/ArknightsResource'],
  [/^https:\/\/raw\.githubusercontent\.com\/yuanyan3060\/ArknightsGameResource\/[a-f0-9]{40}\/skin\/char_[a-z0-9_]+\.png$/, 'yuanyan3060/ArknightsGameResource'],
  [/^https:\/\/arknights\.wiki\.gg\/images\/[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*\.png\?[a-f0-9]{6}$/, 'arknights.wiki.gg'],
] as const;

// ContentImg resolves these paths against the page's image revision and R2 media map.
function isIllustration(id: string, file: string) {
  if (typeof file !== 'string') return false;
  const stem = /^\/content-art\/story-npcs\/(npc_\w+(?:\.\w+)*)\.webp$/.exec(file)?.[1];
  return stem === id || (id === 'npc_Paganini' && (stem === id + '_A' || stem === id + '_B'));
}

export function npcArtSource(npc: NpcEntry, index = 0) {
  const file = npc.art[index];
  if (isIllustration(npc.id, file)) return 'Arkpedia';
  return alternateSources.find(([pattern]) => pattern.test(file))?.[1] ?? 'ArknightsAssets/ArknightsAssets2';
}

export function npcArtUrl(archive: Snapshot, npc: NpcEntry, index = 0): string | undefined {
  const file = npc.art[index];
  if (!archive || !file || !Number.isInteger(index)) return;
  if (isIllustration(npc.id, file) || alternateSources.some(([pattern]) => pattern.test(file))) return file;
  return sceneImage(archive.artRevision, file, true);
}

export function npcById(archive: Snapshot, id?: string) {
  return id ? archive?.entries.find(npc => npc.id === id) : undefined;
}

/** Mixed labels (including Mio and the operator Frost) are intentionally absent. */
export function npcBySpeaker(archive: Snapshot, peopleId?: string) {
  return peopleId ? archive?.entries.find(npc => npc.peopleId === peopleId || npc.speakerIds?.includes(peopleId)) : undefined;
}

export function isNpcArchive(value: unknown): value is NpcArchive {
  if (!value || typeof value !== 'object') return false;
  const archive = value as NpcArchive;
  if (!sha.test(archive.revision) || !sha.test(archive.artRevision) || !Array.isArray(archive.entries) || !archive.entries.length) return false;
  const seen = new Set<string>();
  for (const npc of archive.entries) {
    if (!npc || typeof npc.id !== 'string' || !npc.id.startsWith('npc_') || seen.has(npc.id)
      || typeof npc.name !== 'string' || !npc.name.trim() || typeof npc.icon !== 'string'
      || !/^\/(?:npc-icons|profile-portraits|enemies-icons)\/[\w%()'.-]+\.webp$/.test(npc.icon) || /%(?![a-f0-9]{2})|%2f|%5c/i.test(npc.icon)
      || (npc.artSpoiler !== undefined && npc.artSpoiler !== true)
      || !Array.isArray(npc.art) || npc.art.some((file, i) => typeof file !== 'string' || !npcArtUrl(archive, npc, i))
      || !Array.isArray(npc.journeys) || npc.journeys.some(j => !j || typeof j.title !== 'string' || !/^[a-z0-9_-]+$/i.test(j.chapter)
        || !Number.isSafeInteger(j.firstPart) || j.firstPart < 0 || !Number.isSafeInteger(j.firstLine) || j.firstLine < 0
        || !Number.isSafeInteger(j.lines) || j.lines < 1)
      || npc.lines !== npc.journeys.reduce((sum, j) => sum + j.lines, 0)
      || [npc.aliases, npc.speakerIds].some(ids => ids !== undefined && (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')))
      || (npc.peopleId !== undefined && typeof npc.peopleId !== 'string')
      || (npc.profile && (!['handbook', 'enemy', 'event'].includes(npc.profile.source)
        || typeof npc.profile.title !== 'string' || typeof npc.profile.text !== 'string' || typeof npc.profile.sourceId !== 'string'))) return false;
    seen.add(npc.id);
  }
  return true;
}

/** Keep the Story package's speaker links, spoilers and journeys even when the page has newer artwork. */
export function withNpcIllustrations(archive: NpcArchive, illustrations: Record<string, string[]>): NpcArchive {
  const entries = archive.entries.map(npc => {
    const art = illustrations[npc.id];
    return Array.isArray(art) && art.length && art.every(file => isIllustration(npc.id, file)) ? { ...npc, art } : npc;
  });
  return { ...archive, entries };
}

/** Fetch only on the archive or when a relevant profile is open. Older releases have no snapshot. */
export function useNpcArchive(enabled = true, attempt = 0): Snapshot {
  const illustrations = useReleaseTable<Record<string, string[]>>('story-npc-art');
  const value = useSnapshot<unknown>(enabled ? 'npcs' : undefined, attempt);
  return useMemo(() => value === undefined ? undefined : isNpcArchive(value)
    ? withNpcIllustrations(linkedNpcArchive(value), illustrations) : null, [value, illustrations]);
}
