import { fetchAsset } from '@/lib/assets/assetRetry';
import { KNOWN_LANGUAGES, STARTER_LANGUAGES } from '../languages';
import type { LanguagePack } from '../languageModel';

/** The immutable private build is read-only. Its Worker intentionally rejects
 * every API request. Never use this path for a live site or a mutable alias. */
export function privateReview(origin: string): boolean {
  return /^https:\/\/[a-f0-9]{8}-release-review-arkpedia\.cloudflare-1ff\.workers\.dev$/.test(origin);
}

async function bundled(path: string, signal: AbortSignal) {
  const response = await fetchAsset(path, { signal });
  if (!response.ok) throw Error('Translation preview is unavailable.');
  return await response.json() as Record<string, string>;
}

export async function previewPack(code: string, signal: AbortSignal): Promise<LanguagePack | null> {
  if (!privateReview(window.location.origin) || !STARTER_LANGUAGES.includes(code)) return null;
  const [records, labels] = await Promise.all([
    bundled('/_record-drafts/' + code + '.json', signal), bundled('/_starter-packs/' + code + '.json', signal),
  ]);
  return {
    lang: code, name: KNOWN_LANGUAGES.find(lang => lang.code === code)?.nativeName ?? code,
    version: 'immutable', messages: { ...records, ...labels },
  };
}

export async function previewGuide(code: string, id: string): Promise<Record<string, string> | null> {
  if (!privateReview(window.location.origin) || !STARTER_LANGUAGES.includes(code)) return null;
  const response = await fetchAsset('/_guide-drafts/' + code + '.json');
  if (!response.ok) return null;
  const drafts = await response.json() as Record<string, Record<string, string>>;
  return Object.hasOwn(drafts, id) ? drafts[id] : null;
}
