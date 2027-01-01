import { isStoryLanguage, STORY_LANGUAGE_KEY, type StoryLanguage } from './readerLanguage';

// These dialogs only mount on an explicit click. Start at the reader's
// language without writing a new preference or preloading a second file.
export function initialRelatedLanguage(): StoryLanguage {
  try {
    const value = localStorage.getItem(STORY_LANGUAGE_KEY);
    if (isStoryLanguage(value)) return value;
  } catch { /* Unavailable device storage does not prevent reading. */ }
  return 'en';
}
