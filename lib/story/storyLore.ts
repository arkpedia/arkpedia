import pin from '../../config/story-lore.json';
import tutorials from '../../config/story-tutorials.json';
import { storyLanguages, storyLanguageTags, type RegionalLanguage } from './storyLanguages';
import { catalogueReader, STORY_REVISION } from './storyRelease';

/** Theme-level reading is available from the main book and each
 * published monthly team. These are never numbered reader episodes. */
export function loreTheme(chapter:string) {
  if (!catalogueReader || pin.package !== STORY_REVISION) return;
  const id = /^rogue_[1-5]_month_team_[1-8]$|^rogue_6_month_team_1$/.test(chapter)
    ? chapter.split('_month_')[0] : chapter;
  if (Object.hasOwn(pin.languages.en.hashes, id)) return id;
}

export function lorePlanner(id:string) {
  const season = /^rogue_([0-6])$/.exec(id);
  if (season) return '/game-modes/is?season=' + (Number(season[1]) + 1);
}

export function tutorialTheme(chapter:string) {
  if (catalogueReader && tutorials.package === STORY_REVISION &&
      (chapter === 'act3fun' || chapter === 'act4fun')) return chapter;
}

export type LoreRouteLink = { id:string; title:string; after:number; local?:string };

/** Keep all existing numbered episode links and progress addresses intact.
 * Only expose inserts whose complete transcript passed source validation. */
export function loreRoutes(chapter:string, lang?:string):LoreRouteLink[] {
  if (loreTheme(chapter) !== chapter || !['act1sandbox','sandbox_1'].includes(chapter)) return [];
  const routes:Record<string,(LoreRouteLink & { titles?:Record<RegionalLanguage,string> })[]> = pin.routes;
  const links = routes[chapter] ?? [];
  const language = lang && storyLanguages.find(key => storyLanguageTags[key] === lang);
  if (!language || language === 'en') return links;
  return links.map(({ id, title, after, titles }) => ({ id, title, after, local:titles?.[language] }));
}
