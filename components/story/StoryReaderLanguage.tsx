import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { companionSourceUrl, storyTextUrl } from '@/lib/story/companionText';
import type { StoryLine } from '@/lib/story/nativeStory';
import { isStoryLanguage, storyLanguageTags, storyLanguages } from '@/lib/story/storyLanguages';
import { fetchRegionalText, projectRegionalText } from '@/lib/story/regionalScript';
import { unlinkedEnglishSpeakers } from '@/lib/story/regionalSpeakers';
import { isCompanionEpisode } from '@/lib/story/storyRelease';
import { useStoryLanguagePreference } from '@/lib/story/useStoryLanguagePreference';
import { useDoctorName } from './StoryDoctorSetting';
import { STORY_TEXT } from './strings';
import styles from './StoryReaderOptions.module.css';

const english = { tag:'en', fallback:new Set<number>(), unlinked:new Set<number>() };
export const StoryTextContext = createContext(english);

export { useStoryLanguagePreference };

type Preference = ReturnType<typeof useStoryLanguagePreference>;
export function useRegionalScript(source:StoryLine[] | null | undefined, revision:string, id:string, part:number, path:string, preference:Preference) {
  const { language } = preference;
  const doctor = useDoctorName();
  const companion = isCompanionEpisode(id, part);
  const url = source ? storyTextUrl(revision, id, part, path, language) : undefined;
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => url ? { url, attempt } : undefined, [url, attempt]);
  const [response, setResponse] = useState<{ request:typeof request; raw?:string }>();
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    fetchRegionalText(request.url, companion, controller.signal).catch(() => undefined).then(raw => {
      if (!controller.signal.aborted) setResponse({ request, raw });
    });
    return () => controller.abort();
  }, [request, companion]);

  const current = response?.request === request ? response : undefined;
  const project = useCallback((base:StoryLine[], name:string) => {
    if (!current?.raw || language === 'en') return;
    return projectRegionalText(base, current.raw, name, language, id, part, path);
  }, [current, language, path, id, part]);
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
  const text = useMemo(() => {
    if (translated) return { tag:storyLanguageTags[language], fallback:translated.english, unlinked:translated.unlinked };
    const unlinked = source && unlinkedEnglishSpeakers(source, path);
    return unlinked ? { ...english, unlinked } : english;
  }, [translated, language, source, path]);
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
