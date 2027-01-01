import links from '@/.cache/story-supplement/stage-links.json';
import modes from '@/.cache/story-supplement/stage-modes.json';
import { catalogueReader } from './storyRelease';

type StageRoute = readonly [code:string, slug:string, repeatedName?:string];
const chapters:Record<string,readonly StageRoute[]> = links as unknown as Record<string,readonly StageRoute[]>;
const modeChapters = new Set<string>(modes);

export function storyStageLinks(chapter:string):readonly StageRoute[] {
  return catalogueReader && Object.hasOwn(chapters, chapter) ? chapters[chapter] : [];
}

export function storyStageModeUrl(chapter:string) {
  if (catalogueReader && modeChapters.has(chapter)) return '/stages/content/' + chapter;
}
