import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { officialNameLanguage } from '@/lib/i18n/officialRecordNames';
import { SiteTextContext } from '@/lib/i18n/useSiteText';
import { loadLanguageTitles } from './storyLanguageTitles';
import type { StoryLanguage } from './storyLanguages';
import { useStoryLanguagePreference } from './useStoryLanguagePreference';
import { loadOfficialStoryTitles, officialStoryTitlePath, storyTitleLookups, type OfficialStoryFile } from './officialStoryTitles';

export const StoryTitlesContext = createContext(storyTitleLookups(null));

type File = NonNullable<Awaited<ReturnType<typeof loadLanguageTitles>>>;
const files = new Map<StoryLanguage, File>();

/** Titles follow an explicit selection. Metadata never starts a script request.
 * Keep the verified edition when moving from the list to the reader. */
export function useReadingTitles(language: StoryLanguage) {
  const [loaded, setLoaded] = useState<{ language: StoryLanguage; file: File }>();
  useEffect(() => {
    if (language === 'en' || files.has(language)) return;
    const controller = new AbortController();
    loadLanguageTitles(language, controller.signal).then(file => {
      if (file && !controller.signal.aborted) {
        files.set(language, file);
        setLoaded({ language, file });
      }
    });
    return () => controller.abort();
  }, [language]);
  const file = (loaded?.language === language ? loaded.file : files.get(language)) ?? null;
  return useMemo(() => storyTitleLookups(file, language !== 'en'), [file, language]);
}

function useStoryTitles() {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const { language } = useStoryLanguagePreference();
  const reading = useReadingTitles(language);
  // Without an opt-in retain the site's existing localized shelf and map.
  const official = language === 'en' ? officialNameLanguage(lang) : undefined;
  const url = official ? contentUrl(officialStoryTitlePath(official)) : null;
  const [loaded, setLoaded] = useState<{ url: string; file: OfficialStoryFile | null } | null>(null);
  useEffect(() => {
    if (!official || !url) return;
    let current = true;
    loadOfficialStoryTitles(url, official).then(file => { if (current) setLoaded({ url, file }); });
    return () => { current = false; };
  }, [url, official]);
  const file = loaded?.url === url ? loaded.file : null;
  return useMemo(() => reading.explicitLanguage ? reading : storyTitleLookups(file), [file, reading]);
}

export function OfficialStoryTitlesProvider({ children }: { children: ReactNode }) {
  const words = useStoryTitles();
  return <StoryTitlesContext.Provider value={words}>{children}</StoryTitlesContext.Provider>;
}

export const useOfficialStoryTitles = () => useContext(StoryTitlesContext);
