// Shared by chapter titles, text selectors and the reader. Keep the device
// preference independent of the player, art and source manifests.
export const STORY_LANGUAGE_KEY = 'arkpedia.reader-language.local.v1';
export const storyLanguages = ['en', 'jp', 'kr', 'cn', 'tw'] as const;
export type StoryLanguage = typeof storyLanguages[number];
export type RegionalLanguage = Exclude<StoryLanguage, 'en'>;
export const storyLanguageTags = { en:'en', jp:'ja', kr:'ko', cn:'zh-Hans', tw:'zh-Hant' };

export function isStoryLanguage(value:unknown):value is StoryLanguage {
  return storyLanguages.some(language => language === value);
}
