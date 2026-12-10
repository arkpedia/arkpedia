import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { officialNameLanguage } from '@/lib/i18n/officialRecordNames';
import { SiteTextContext } from '@/lib/i18n/useSiteText';
import { loadOfficialStoryTitles, officialStoryTitlePath, storyTitleLookups, type OfficialStoryFile } from './officialStoryTitles';

const StoryTitlesContext = createContext(storyTitleLookups(null));

function useStoryTitles() {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = officialNameLanguage(lang);
  const url = official ? contentUrl(officialStoryTitlePath(official)) : null;
  const [loaded, setLoaded] = useState<{ url: string; file: OfficialStoryFile | null } | null>(null);
  useEffect(() => {
    if (!official || !url) return;
    let current = true;
    loadOfficialStoryTitles(url, official).then(file => { if (current) setLoaded({ url, file }); });
    return () => { current = false; };
  }, [url, official]);
  const file = loaded?.url === url ? loaded.file : null;
  return useMemo(() => storyTitleLookups(file), [file]);
}

export function OfficialStoryTitlesProvider({ children }: { children: ReactNode }) {
  const words = useStoryTitles();
  return <StoryTitlesContext.Provider value={words}>{children}</StoryTitlesContext.Provider>;
}

export const useOfficialStoryTitles = () => useContext(StoryTitlesContext);
