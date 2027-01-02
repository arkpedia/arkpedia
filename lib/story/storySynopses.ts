import pin from '../../config/story-language-synopses.json';
import { canonicalStoryPart } from './storyAliases';
import { storySha256 } from './storyDigest';
import { isStoryLanguage, type StoryLanguage } from './storyLanguages';
import { localReader, STORY_REVISION } from './storyPackage';
import { synopsisBucket, validSynopsisFile } from './storySynopsisRows.mjs';
import { readStoryTextShard } from './storyTextShard';

export type SynopsisAddress = { id:string; index:number; path:string; revision:string; summary?:string };
export type SynopsisResult = { text?:string; language:StoryLanguage; notice?:'missing' | 'failed' };
const extras:Record<string,{path:string; english:string}> = pin.extras;
const digest = (text:string) => storySha256(new TextEncoder().encode(text));

function source({ id, index, path, revision }:SynopsisAddress) {
  if (localReader || pin.package !== STORY_REVISION || revision !== pin.source ||
      !/^[a-z0-9_]{1,80}$/.test(id) || !Number.isSafeInteger(index) || index < 0) return;
  const key = id + '/' + canonicalStoryPart(id,index);
  const extra = extras[key];
  if (extra && extra.path !== path) return;
  return { key, extra };
}

export function hasStorySynopsis(address:SynopsisAddress) {
  return !!(address.summary || source(address)?.extra);
}

/** Check the exact script, section and English source before showing a
 * translation. Only archive endings need a separate English text file. */
export async function loadStorySynopsis(address:SynopsisAddress, language:StoryLanguage,
  signal:AbortSignal, fetchImpl = fetch):Promise<SynopsisResult | undefined> {
  if (signal.aborted || !isStoryLanguage(language)) return;
  const { id, path, summary } = address;
  const origin = source(address);
  if (!origin || (language === 'en' && summary)) {
    return summary ? { text:summary, language:'en', notice:language === 'en' ? undefined : 'missing' } : undefined;
  }
  const { key, extra } = origin;
  if (!summary && !extra) return;
  const english = summary ? await digest(summary) : extra.english;
  async function read(locale:StoryLanguage) {
    const bucket = synopsisBucket(id,locale);
    const url = '/story-reader-supplement/' + pin.revision + '/synopses/' + locale + '/' + bucket + '.json';
    const file = await readStoryTextShard({ url, hash:pin.hashes[locale][bucket] }, 96 * 1024, signal, fetchImpl);
    if (signal.aborted || !validSynopsisFile(file,pin.source,locale,bucket)) return;
    const row = file.rows[key];
    if (!row || row.path !== path || row.english !== english || (locale === 'en' && await digest(row.text) !== english)) return;
    return row.text;
  }
  const missing = language === 'tw' && pin.missingTW.includes(key);
  if (language !== 'en' && !missing) {
    const text = await read(language);
    if (signal.aborted) return;
    if (text) return { text, language };
  }
  const text = summary || await read('en');
  if (signal.aborted) return;
  if (!text) return { language:'en', notice:'failed' };
  return { text, language:'en', notice:language === 'en' ? undefined : missing ? 'missing' : 'failed' };
}
