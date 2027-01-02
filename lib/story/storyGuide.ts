import pin from '../../config/story-guide.json';
import type { StoryEpisode, StoryLine } from './nativeStory';
import { isStoryLanguage, type StoryLanguage } from './readerLanguage';
import { storyClientHandoff } from './storyClient';
import { validGuide } from './storyGuideRows.mjs';
import { catalogueReader, STORY_REVISION } from './storyRelease';
import { readStoryTextShard } from './storyTextShard';

type Part = Pick<StoryEpisode,'index'|'path'>;

/** The exact terminal battle plus wait is the only entry. */
export function prologueGuide(revision:string, part:Part, next:Part|undefined, line:StoryLine) {
  return catalogueReader && pin.package === STORY_REVISION && pin.source === revision &&
    part.index === 0 && part.path === 'obt/guide/beg/0_welcome_to_guide' &&
    next?.index === 1 && next.path === 'obt/guide/beg/2_guide_to_home' &&
    storyClientHandoff({ kind:'narration', text:'', cues:line.endCues })?.kind === 'tutorial';
}

export async function loadGuide(language:StoryLanguage, signal:AbortSignal, fetchImpl = fetch) {
  if (!catalogueReader || pin.package !== STORY_REVISION || !isStoryLanguage(language)) return;
  const editions:StoryLanguage[] = language === 'en' ? ['en'] : [language,'en'];
  for (const edition of editions) {
    const url = '/story-reader-supplement/' + pin.revision + '/guide/' + edition + '.json';
    const data = await readStoryTextShard({ url, hash:pin.hashes[edition] },16 * 1024,signal,fetchImpl);
    if (signal.aborted) return;
    if (validGuide(data,pin.source,edition)) return { language:edition, groups:data.groups };
  }
}
