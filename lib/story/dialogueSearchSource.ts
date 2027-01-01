import { fetchAsset } from '../assets/assetRetry';
import type { DialogueSection, DialogueSource } from './dialogueSearch';
import type { StoryLine, StoryStats } from './nativeStory';
import { extendStoryStats } from './nativeStoryHooks';
import { doctorLines, type DoctorMarkers } from './storyDoctor';
import { readDoctorName } from './storyDoctorStorage';
import { loadStoryEffects, patchStoryEffects } from './storyEffectPackage';
import { isCompanionEpisode, storyExtensionUrl, storyReaderUrl } from './storyRelease';
import { readReplies, validStoryPart } from './storyReplies';
import { dialogueGaps } from './storyRowAddress';
import { storyChapterSnapshot, storyLinesSnapshot } from './storySnapshot';

const markers: DoctorMarkers = require('./storyDoctorData.json');

async function get<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 15000);
  try {
    const response = await fetchAsset(url, { signal: controller.signal, credentials: 'same-origin',
      referrerPolicy: 'no-referrer', redirect: 'error' });
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw Error('Story request failed');
    return await response.json();
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

/** A batch shares chapter lookups. Once it ends, retain only its matching
 * lines, never a collection of whole transcripts or scene assets. */
export function dialogueSource(signal: AbortSignal) {
  const chapters = new Map<string, Promise<StoryStats | null>>();
  function stats(url: string) {
    let result = chapters.get(url);
    if (!result) {
      result = get<StoryStats>(url, signal);
      chapters.set(url, result);
    }
    return result;
  }
  return async ({ id, part }: DialogueSection): Promise<DialogueSource | null> => {
    if (!validStoryPart(id, part)) return null;
    const record = await stats(storyReaderUrl(id));
    if (!record || signal.aborted) return null;
    const extra = isCompanionEpisode(id, part) && storyExtensionUrl(id);
    const chapter = extendStoryStats(storyChapterSnapshot(record, id), extra ? await stats(extra) : undefined);
    const episode = chapter.sections.find(row => row.index === part);
    if (!episode || signal.aborted) return null;
    const key = id + '/' + part;
    const rows = await get<StoryLine[]>(storyReaderUrl(key), signal);
    if (!rows || signal.aborted) return null;
    if (!Array.isArray(rows) || !rows.length || !/^[a-f0-9]{40}$/i.test(chapter.revision)) throw Error('Invalid story data');
    // Only these two compatibility shards insert dialogue. Skip the purely
    // visual and timing patches for all other scripts.
    const patched = dialogueGaps[key] ? patchStoryEffects(await loadStoryEffects(id, part), id, part, rows) : rows;
    const lines = doctorLines(storyLinesSnapshot(patched, id, episode.cast), id, part, readDoctorName(), markers);
    return { revision: chapter.revision, path: episode.path, lines, answers: readReplies(id, part, chapter.revision, lines) };
  };
}
