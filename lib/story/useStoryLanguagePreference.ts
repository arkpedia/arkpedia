import { useSyncExternalStore } from 'react';
import { initialRelatedLanguage } from './relatedLanguage';
import { isStoryLanguage, STORY_LANGUAGE_KEY, type StoryLanguage } from './storyLanguages';

// One explicit choice updates mounted chapter and transcript pickers together.
// Never infer a regional text request from a site locale, URL or account save.
const changed = 'arkpediaReaderLanguageChanged';
let transient:StoryLanguage | undefined;
const read = () => transient ?? initialRelatedLanguage();
const server = ():StoryLanguage => 'en';

export function subscribeStoryLanguage(refresh:() => void) {
  const storage = (event:StorageEvent) => {
    if (event.key !== STORY_LANGUAGE_KEY && event.key !== null) return;
    transient = undefined;
    refresh();
  };
  window.addEventListener(changed, refresh);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(changed, refresh);
    window.removeEventListener('storage', storage);
  };
}

function selectLanguage(next:StoryLanguage) {
  if (!isStoryLanguage(next) || typeof window === 'undefined') return;
  try {
    if (next === 'en') localStorage.removeItem(STORY_LANGUAGE_KEY);
    else localStorage.setItem(STORY_LANGUAGE_KEY, next);
    transient = undefined;
  } catch { transient = next; }
  window.dispatchEvent(new Event(changed));
}

export function useStoryLanguagePreference() {
  const language = useSyncExternalStore(subscribeStoryLanguage, read, server);
  return { language, selectLanguage };
}
