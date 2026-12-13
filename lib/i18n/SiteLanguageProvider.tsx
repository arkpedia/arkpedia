import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import { setSetting } from '@/lib/settings/siteSettings';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import type { LanguagePack } from './languageModel';
import { LANGUAGE_CODE } from './languages';
import { useLiveLanguages } from './liveLanguages';
import { SOURCE_LANGUAGE } from './siteText';
import { SiteTextContext, type SiteTextState } from './useSiteText';
import { TranslationIndex, REVIEW_UPDATE } from './review/index';
import { previewPack, privateReview } from './review/privateReview';

const PACK_KEY = 'arkpedia:site-text';
const PREVIEW_KEY = 'arkpedia:site-text-preview';
const CHOSEN_EVENT = 'arkpedia:site-language';
const ENGLISH: SiteTextState = { lang: SOURCE_LANGUAGE, pack: null };
const CHECKING: SiteTextState = { ...ENGLISH, checkingLanguage: true };

function storedPack(code: string): LanguagePack | null {
  try {
    const pack = JSON.parse(localStorage.getItem(PACK_KEY) ?? 'null') as LanguagePack | null;
    return pack && pack.lang === code && pack.messages && typeof pack.messages === 'object' ? pack : null;
  } catch { return null; }
}

async function fetchPack(code: string, preview: boolean, signal: AbortSignal): Promise<LanguagePack | null> {
  if (preview && privateReview(window.location.origin)) return previewPack(code, signal);
  const url = `/api/site-text?lang=${encodeURIComponent(code)}${preview ? '&preview=1' : ''}`;
  // One retry for a network or service failure. Never retry a refusal, or
  // substitute bundled drafts for a language whose status we couldn't check.
  const request = () => fetch(url, { cache: 'no-store', signal, referrerPolicy: 'origin' });
  let response = await request().catch(() => null);
  if (!response || response.status >= 500) {
    signal.throwIfAborted();
    await new Promise<void>(resolve => setTimeout(resolve, 350 + Math.random() * 400));
    signal.throwIfAborted();
    response = await request();
  }
  if (response.status === 404) return null;
  if (!response.ok) throw Error('Language unavailable');
  const pack = await response.json() as LanguagePack;
  if (pack?.lang !== code || !pack.messages || typeof pack.messages !== 'object' || Array.isArray(pack.messages)) {
    throw Error('Invalid language pack');
  }
  return pack;
}

/** A language Admin's preview link asked for, kept for this tab: `?lang=ja` on any address. */
function previewLanguage(): string | null {
  try {
    const asked = new URLSearchParams(window.location.search).get('lang');
    if (asked === SOURCE_LANGUAGE) sessionStorage.removeItem(PREVIEW_KEY);
    else if (asked && LANGUAGE_CODE.test(asked)) sessionStorage.setItem(PREVIEW_KEY, asked);
    return sessionStorage.getItem(PREVIEW_KEY);
  } catch { return null; }
}

/**
 * Puts the reader's language under the site's text.
 *
 * The page arrives in English, from the server and on the first browser render alike, so
 * the cache holds one copy of each page and nothing disagrees while it wakes. Straight
 * after, the browser can reuse a stored live pack once the site confirms its version.
 *
 * A language is used only while the site offers it: one that was hidden or removed reads as
 * English again. A preview link shows a language that is not live yet, in that tab only.
 */
export default function SiteLanguageProvider({ children }: { children: ReactNode }) {
  // Static release renders supply the router through context, without an App prop.
  const { asPath, pathname, query } = useRouter();
  const page = (asPath || pathname).split(/[?#]/)[0];
  const previewCode = typeof query?.lang === 'string' ? query.lang : undefined;
  const chosen = useSiteSetting('language');
  const live = useLiveLanguages();
  const [state, setState] = useState<SiteTextState>(ENGLISH);
  // Do not start the saved language before reading this tab's preview intent.
  const [preview, setPreview] = useState<string | null>();
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const reload = () => setRefresh(count => count + 1);
    window.addEventListener(REVIEW_UPDATE, reload);
    return () => window.removeEventListener(REVIEW_UPDATE, reload);
  }, []);

  useClientLayoutEffect(() => {
    // A shallow language switch keeps this provider and the music player mounted.
    setPreview(previewLanguage());
    // Choosing a language in Settings ends a preview.
    const chose = () => setPreview(null);
    window.addEventListener(CHOSEN_EVENT, chose);
    return () => window.removeEventListener(CHOSEN_EVENT, chose);
  }, [previewCode]);
  const wanted = preview === undefined ? SOURCE_LANGUAGE : preview ?? chosen;
  const isPreview = typeof preview === 'string';
  // A preview is verified by its own request. Hydrating the live language
  // list must not abort it and start a second read of the same translations.
  const known = isPreview || live !== null;
  const version = isPreview ? undefined : live?.find(language => language.code === wanted)?.version;
  useClientLayoutEffect(() => {
    if (wanted === SOURCE_LANGUAGE || !known) { setState(ENGLISH); return; }
    if (!isPreview && !version) {
      // No longer offered: English, and the kept copy goes.
      setState(ENGLISH);
      try { localStorage.removeItem(PACK_KEY); } catch { /* Nothing kept. */ }
      return;
    }
    const show = (pack: LanguagePack) => setState({ lang: wanted, pack: pack.messages, name: pack.name,
      preview: isPreview, version: pack.version, changedRecords: pack.changedRecords, reporting: pack.reporting });
    const kept = !isPreview && !refresh && storedPack(wanted);
    if (kept && kept.version === version) { show(kept); return; }
    // A same-language staff save refreshes in place. A switch discards the
    // previous overlay before paint, even when the next request is slow.
    setState(current => current.lang === wanted && !!current.preview === isPreview &&
      (isPreview || current.version === version) ? current : CHECKING);
    const controller = new AbortController();
    fetchPack(wanted, isPreview, controller.signal).then(pack => {
      if (controller.signal.aborted) return;
      if (!pack) {
        setState(ENGLISH);
        if (storedPack(wanted)) { try { localStorage.removeItem(PACK_KEY); } catch { /* Not kept. */ } }
        if (isPreview) { try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* Not kept. */ } setPreview(null); }
        return;
      }
      if (!isPreview) {
        try { localStorage.setItem(PACK_KEY, JSON.stringify(pack)); } catch { /* Keep it for this page. */ }
      }
      show(pack);
    }).catch(() => {
      // Keep the tab's choice, but never display an unverified pack.
      if (!controller.signal.aborted) setState(ENGLISH);
    });
    return () => controller.abort();
  }, [wanted, isPreview, known, version, refresh]);

  // The document says which language its text is in, for a screen reader's voice and the
  // browser's own translate offer.
  useEffect(() => { document.documentElement.lang = state.lang; }, [state.lang]);

  const value = useMemo(() => {
    if (state.lang === SOURCE_LANGUAGE || typeof window === 'undefined' || page.startsWith('/dashboard/')) return state;
    const admin = ['admin.arkpedia.net', 'admin.localhost'].includes(window.location.hostname);
    if (!admin && !state.reporting) return state;
    return { ...state, index: new TranslationIndex(state.lang, admin) };
  }, [state, page]);
  return <SiteTextContext.Provider value={value}>{children}</SiteTextContext.Provider>;
}

/** Chooses the language the site's text is read in, here and in every other tab. */
export function chooseSiteLanguage(code: string): void {
  try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* Not kept. */ }
  setSetting('language', code);
  // A tab on a preview link follows the choice too.
  window.dispatchEvent(new Event(CHOSEN_EVENT));
}
