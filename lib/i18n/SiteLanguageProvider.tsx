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

function storedPack(code: string): LanguagePack | null {
  try {
    const pack = JSON.parse(localStorage.getItem(PACK_KEY) ?? 'null') as LanguagePack | null;
    return pack && pack.lang === code && pack.messages && typeof pack.messages === 'object' ? pack : null;
  } catch { return null; }
}

async function fetchPack(code: string, preview: boolean, signal: AbortSignal): Promise<LanguagePack | null> {
  if (preview && privateReview(window.location.origin)) return previewPack(code, signal);
  const response = await fetch(`/api/site-text?lang=${encodeURIComponent(code)}${preview ? '&preview=1' : ''}`, { cache: 'no-store', signal });
  if (!response.ok) return null;
  const pack = await response.json() as LanguagePack;
  return pack?.lang === code && pack.messages && typeof pack.messages === 'object' ? pack : null;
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
 * after, before the browser paints, a language the reader chose is laid over it from the
 * copy this browser kept; the site is then asked whether that copy is still the current one.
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
  const [preview, setPreview] = useState<string | null>(null);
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
  const wanted = preview ?? chosen;
  const isPreview = preview !== null && preview === wanted;

  // Before the first paint after the page wakes: the copy this browser kept.
  useClientLayoutEffect(() => {
    if (wanted === SOURCE_LANGUAGE) { setState(ENGLISH); return; }
    const kept = storedPack(wanted);
    setState(kept ? { lang: wanted, pack: kept.messages, name: kept.name, preview: isPreview, version: kept.version, changedRecords: kept.changedRecords, reporting: kept.reporting } : ENGLISH);
  }, [wanted, isPreview]);

  // Then the site's word on it: is the language offered, and is the kept copy current.
  const offered = live?.find(language => language.code === wanted);
  const known = live !== null;
  const version = offered?.version;
  useEffect(() => {
    if (wanted === SOURCE_LANGUAGE || (!isPreview && !known)) return;
    if (!isPreview && !version) {
      // No longer offered: English, and the kept copy goes.
      setState(ENGLISH);
      try { localStorage.removeItem(PACK_KEY); } catch { /* Nothing kept. */ }
      return;
    }
    if (!isPreview && !refresh && storedPack(wanted)?.version === version) return;
    const controller = new AbortController();
    fetchPack(wanted, isPreview, controller.signal).then(pack => {
      if (controller.signal.aborted) return;
      if (!pack) {
        if (isPreview) { try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* Not kept. */ } setPreview(null); }
        return;
      }
      try { localStorage.setItem(PACK_KEY, JSON.stringify(pack)); } catch { /* A full or blocked store: the language lasts for this page. */ }
      setState({ lang: wanted, pack: pack.messages, name: pack.name, preview: isPreview, version: pack.version, changedRecords: pack.changedRecords, reporting: pack.reporting });
    }).catch(() => { /* Offline or refused: what is on screen stays. */ });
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
