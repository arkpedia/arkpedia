import { fetchAsset } from '../assets/assetRetry';
import { storyTextUrl } from './companionText';
import type { DialogueSection, DialogueSource } from './dialogueSearch';
import type { StoryLine, StoryStats } from './nativeStory';
import { extendStoryStats } from './nativeStoryHooks';
import { fetchRegionalText, projectRegionalText } from './regionalScript';
import { doctorLines, type DoctorMarkers } from './storyDoctor';
import { readDoctorName } from './storyDoctorStorage';
import { loadStoryEffects, patchStoryEffects } from './storyEffectPackage';
import type { StoryLanguage } from './storyLanguages';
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
export function dialogueSource(signal: AbortSignal, language: StoryLanguage = 'en') {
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
    // The regional validator also compares lettering, stamps and clear
    // commands. Load the same local command data as Scene for those checks.
    // English-only searches need just the two inserted-dialogue repairs.
    const patched = language !== 'en' || dialogueGaps[key]
      ? patchStoryEffects(await loadStoryEffects(id, part), id, part, rows) : rows;
    if (signal.aborted) return null;
    const name = readDoctorName();
    const lines = doctorLines(storyLinesSnapshot(patched, id, episode.cast), id, part, name, markers);
    const base = { revision: chapter.revision, path: episode.path, lines, answers: readReplies(id, part, chapter.revision, lines) };
    if (language === 'en') return base;
    const url = storyTextUrl(base.revision, id, part, base.path, language);
    if (!url) return { ...base, notice:'missing' };
    const raw = await fetchRegionalText(url, isCompanionEpisode(id, part), signal);
    if (signal.aborted) return null;
    // A transient failure can be retried. Only a known gap or a complete
    // but unaligned script is searched as an explicitly marked fallback.
    if (!raw) throw Error('Story translation failed');
    const translated = projectRegionalText(lines, raw, name, language, id, part, base.path);
    if (!translated) return { ...base, notice:'mismatch' };
    const notice = translated.reflowed ? 'reflowed' : translated.english.size ? 'partial' : undefined;
    return { ...base, lines:translated.lines, english:translated.english, notice };
  };
}
