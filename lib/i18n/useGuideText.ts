import { useCallback, useContext, useEffect, useState } from 'react';
import { guideTextKey, guideDocument } from './guideText';
import { privateReview, previewGuide } from './review/privateReview';
import { SOURCE_LANGUAGE } from './siteText';
import { SiteTextContext } from './useSiteText';

/** A guide line in the reader's language: the text, and the language it is in (null while English). */
export type GuideText = (field: string, english: string) => { text: string; lang: string | null };

const loads = new Map<string, Promise<Record<string, string> | null>>();

async function load(url: string): Promise<Record<string, string> | null> {
  try {
    if (privateReview(window.location.origin)) {
      const query = new URL(url, window.location.origin).searchParams;
      return query.get('preview') === '1' ? previewGuide(query.get('lang') ?? '', query.get('operator') ?? '') : null;
    }
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json() as { lines?: unknown };
    const lines = data?.lines;
    if (!lines || typeof lines !== 'object' || Array.isArray(lines)) return null;
    return Object.fromEntries(Object.entries(lines).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  } catch {
    return null;
  }
}

/**
 * An operator's written guide in the reader's language (lib/i18n/guideText.ts). English readers,
 * and an operator whose guide has no written line (`hasText` false), fetch nothing. A line shows
 * its translation only where one was made from the very English on screen; every other line,
 * and every line while loading or after a failure, is the English.
 */
export function useGuideText(internalName: string | null | undefined, hasText: boolean): GuideText {
  const { lang, preview, index, version } = useContext(SiteTextContext);
  const address = lang !== SOURCE_LANGUAGE && hasText && internalName && /^[a-z0-9_]+$/i.test(internalName)
    ? `/api/guide-text?lang=${encodeURIComponent(lang)}&operator=${encodeURIComponent(internalName)}${preview ? '&preview=1' : ''}` : null;
  const url = address && index && version ? address + '&v=' + encodeURIComponent(version) : address;
  const [lines, setLines] = useState<{ url: string; lines: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!url) return;
    let current = true;
    let pending = loads.get(url);
    if (!pending) { pending = load(url); loads.set(url, pending); }
    pending.then(found => { if (current && found) setLines({ url, lines: found }); });
    return () => { current = false; };
  }, [url]);
  const shown = lines && lines.url === url ? lines.lines : null;
  return useCallback((field, english) => {
    const key = guideTextKey(field, english);
    const translated = shown?.[key];
    if (internalName && shown) index?.record(guideDocument(internalName), key, english.trim(), translated ?? '', translated ?? english);
    return translated ? { text: translated, lang } : { text: english, lang: null };
  }, [shown, lang, index, internalName]);
}
