import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { companionRows, companionSourceUrl, companionTextUrl } from '@/lib/story/companionText';
import type { StoryLine } from '@/lib/story/nativeStory';
import {
  STORY_LANGUAGE_KEY, isStoryLanguage, regionalLines, regionalScriptUrl, storyLanguageTags, storyLanguages, type StoryLanguage,
} from '@/lib/story/readerLanguage';
import { displayRegionalDoctorLines, parseRegionalStory } from '@/lib/story/storyDoctor';
import { isCompanionEpisode } from '@/lib/story/storyRelease';
import { useDoctorName } from './StoryDoctorSetting';
import { STORY_TEXT } from './strings';
import styles from './StoryReaderOptions.module.css';

const english = { tag:'en', fallback:new Set<number>() };
export const StoryTextContext = createContext(english);

// Loading other regional text is a device-local choice. Never infer consent
// from the interface language, account restore, URL or imported progress.
export function useStoryLanguagePreference() {
  const [language, setLanguage] = useState<StoryLanguage>('en');
  useEffect(() => {
    try {
      const local = localStorage.getItem(STORY_LANGUAGE_KEY);
      if (isStoryLanguage(local)) setLanguage(local);
    } catch { /* Storage is optional. */ }
  }, []);
  function selectLanguage(next:StoryLanguage) {
    setLanguage(next);
    try {
      if (next === 'en') localStorage.removeItem(STORY_LANGUAGE_KEY);
      else localStorage.setItem(STORY_LANGUAGE_KEY, next);
    } catch { /* Keep the selection while the reader is open. */ }
  }
  return { language, selectLanguage };
}

async function fetchText(url:string, companion:boolean, signal:AbortSignal) {
  // The private review cookie is needed only for the site's own text shards.
  if (companion && !url.startsWith('/story-reader-supplement/')) return;
  const response = await fetch(url, { signal, credentials:companion ? 'same-origin' : 'omit', referrerPolicy:'no-referrer', redirect:'error' });
  const mime = companion ? 'application/json' : 'text/plain';
  const limit = (companion ? 512 : 256) * 1024;
  if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== mime ||
    Number(response.headers.get('content-length')) > limit) return;
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength <= limit) return new TextDecoder('utf-8', { fatal:true }).decode(bytes);
}

type Preference = ReturnType<typeof useStoryLanguagePreference>;
export function useRegionalScript(source:StoryLine[] | null | undefined, revision:string, id:string, part:number, path:string, preference:Preference) {
  const { language } = preference;
  const doctor = useDoctorName();
  const companion = isCompanionEpisode(id, part);
  const url = !source || language === 'en' ? undefined : companion
    ? companionTextUrl(id, part, language) : regionalScriptUrl(revision, path, language);
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => url ? { url, attempt } : undefined, [url, attempt]);
  const [response, setResponse] = useState<{ request:typeof request; raw?:string }>();
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 15000);
    fetchText(request.url, companion, controller.signal).catch(() => undefined).then(raw => {
      if (active) setResponse({ request, raw });
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [request, companion]);

  const current = response?.request === request ? response : undefined;
  const project = useCallback((base:StoryLine[], name:string) => {
    if (!current?.raw || language === 'en') return;
    try {
      let rows:StoryLine[];
      let reflowed = false;
      if (companion) {
        const result = companionRows(current.raw, id, part, path, language);
        if (!result) return;
        reflowed = !!result.reflowed;
        rows = displayRegionalDoctorLines(result, language, name);
      } else rows = parseRegionalStory(current.raw, language, name);
      const aligned = regionalLines(base, rows, language, path);
      return aligned && { ...aligned, reflowed };
    } catch { /* An unreadable or misaligned section stays in English. */ }
  }, [current, language, path, companion, id, part]);
  const translated = useMemo(() => source ? project(source, doctor) : undefined, [source, project, doctor]);
  // Rebuild from the same local response on explicit export only. Even
  // untranslated rows must use the original, unpersonalized English script.
  function offline(original:StoryLine[] | null | undefined) {
    if (!original) throw new Error('Unavailable story');
    if (!translated) return original;
    const clean = project(original, '');
    if (!clean) throw new Error('Unaligned story');
    return clean.lines;
  }
  const text = useMemo(() => translated ? { tag:storyLanguageTags[language], fallback:translated.english } : english,
    [translated, language]);
  const status = !source || language === 'en' ? undefined : !url ? 'reader.languageMissing' :
    !current ? 'reader.languageLoading' : !current.raw ? 'reader.languageFailed' : !translated ? 'reader.languageMissing' :
    translated.reflowed ? 'reader.languageReflowed' : translated.english.size ? 'reader.languagePartial' : undefined;
  const sourceUrl = !translated || language === 'en' ? undefined :
    companion ? companionSourceUrl(revision, path, language) : url;
  return { ...preference, lines:translated?.lines ?? source, text, status, sourceUrl, offline,
    retry:() => setAttempt(n => n + 1) } as const;
}

export function StoryLanguagePicker({ selection }: { selection:ReturnType<typeof useRegionalScript> }) {
  const t = useSiteText(STORY_TEXT);
  const { status, language, selectLanguage, retry } = selection;
  return <>
    <div className={styles.select}>
      <span>{t('reader.storyLanguage')}</span>
      <StyledSelect label={t('reader.storyLanguage')} value={language} align="end"
        options={storyLanguages.map(value => ({ value, label:t(`reader.${value}`) }))}
        onChange={value => { if (isStoryLanguage(value)) selectLanguage(value); }} />
    </div>
    <p>{t('reader.languageInfo')}</p>
    {status && <p role="status">{t(status)} {status === 'reader.languageFailed' &&
      <button className="ghost btn-sm" type="button" onClick={retry}>{t('reader.retry')}</button>}</p>}
  </>;
}
