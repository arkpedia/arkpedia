import pin from '../../config/story-language-titles.json';
import { localReader, STORY_REVISION } from './storyPackage';
import { isStoryLanguage, storyLanguageTags, type StoryLanguage } from './storyLanguages';
import { validLanguageTitles } from './storyLanguageTitleRows.mjs';
import { readStoryTextShard } from './storyTextShard';

export async function loadLanguageTitles(language: StoryLanguage, signal: AbortSignal, fetchImpl = fetch) {
  if (localReader || pin.package !== STORY_REVISION || !isStoryLanguage(language) || language === 'en') return;
  const url = '/story-reader-supplement/' + pin.revision + '/titles/' + language + '.json';
  const data = await readStoryTextShard({ url, hash:pin.hashes[language] }, 384 * 1024, signal, fetchImpl);
  if (signal.aborted || !validLanguageTitles(data, pin.source, language)) return;
  return { version:1 as const, lang:storyLanguageTags[language], groups:data.groups };
}
