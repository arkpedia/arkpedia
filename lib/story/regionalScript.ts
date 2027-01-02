import { fetchAsset } from '../assets/githubRetry.mjs';
import { companionRows } from './companionText';
import type { StoryLine } from './nativeStory';
import { regionalLines, type RegionalLanguage } from './readerLanguage';
import { displayRegionalDoctorLines, parseRegionalStory } from './storyDoctor';
import { isCompanionEpisode } from './storyRelease';

/** The URL is derived from the pinned catalogue alone. Neither the reader
 * nor dialogue search sends names, queries, answers or the referring page. */
export async function fetchRegionalText(url:string, companion:boolean, signal:AbortSignal) {
  // Only same-origin shards need the private review cookie.
  if (signal.aborted || (companion && !url.startsWith('/story-reader-supplement/'))) return;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = setTimeout(abort, 15000);
  signal.addEventListener('abort', abort, { once:true });
  try {
    const response = await fetchAsset(url, { signal:controller.signal, credentials:companion ? 'same-origin' : 'omit',
      referrerPolicy:'no-referrer', redirect:'error' });
    const mime = companion ? 'application/json' : 'text/plain';
    const limit = (companion ? 512 : 256) * 1024;
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== mime ||
      Number(response.headers.get('content-length')) > limit) return;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength <= limit && !controller.signal.aborted) return new TextDecoder('utf-8', { fatal:true }).decode(bytes);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

/** Apply exactly the same row and branch checks before display, search,
 * comparison or export. Personalization happens only after the response. */
export function projectRegionalText(base:StoryLine[], raw:string, name:string, language:RegionalLanguage,
  id:string, part:number, path:string) {
  try {
    let rows:StoryLine[];
    let reflowed = false;
    if (isCompanionEpisode(id, part)) {
      const result = companionRows(raw, id, part, path, language);
      if (!result) return;
      reflowed = !!result.reflowed;
      rows = displayRegionalDoctorLines(result, language, name);
    } else rows = parseRegionalStory(raw, language, name);
    const aligned = regionalLines(base, rows, language, path);
    return aligned && { ...aligned, reflowed };
  } catch { /* An unreadable or misaligned section stays in English. */ }
}
