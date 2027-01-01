import pin from '../../config/story-catalogue-supplement.json';
import { companionBucket, companionTextRows } from './companionBucket.mjs';
import { nativeScriptUrl, type StoryLine } from './nativeStory';
import { isStoryLanguage, type RegionalLanguage, type StoryLanguage } from './readerLanguage';
import { isCompanionEpisode } from './storyRelease';

const archivedLocale = (language:RegionalLanguage) =>
  language === 'jp' ? 'ja_JP' : language === 'kr' ? 'ko_KR' : undefined;

/** The archived regional files are distinct from the current
 * regional text. Each language pin lists the exact missing addresses. */
export function companionTextUrl(id:string, part:number, language:StoryLanguage) {
  if (!isStoryLanguage(language) || language === 'en' || !isCompanionEpisode(id, part)) return;
  const absent: string[] = pin.languages[language].missing;
  if (absent.includes(id + '/' + part)) return;
  return '/story-reader-supplement/' + pin.revision + '/' + language + '/' + companionBucket(id, part) + '.json';
}

export function companionSourceUrl(revision:string, path:string, language:RegionalLanguage) {
  if (!isStoryLanguage(language)) return;
  try {
    if (revision === pin.miniRevision || revision === pin.archiveRevision) {
      // Validate the exact allowlisted English script before substituting
      // a different repository and folder for a regional client.
      const english = nativeScriptUrl(revision, path);
      const locale = archivedLocale(language);
      if (locale) return english.replace('/en_US/', '/' + locale + '/');
      if (language === 'cn') return 'https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/' +
        pin.archiveChinaRevision + '/zh_CN/gamedata/story/' + path + '.txt';
      if (revision === pin.archiveRevision && language === 'tw') {
        return nativeScriptUrl(pin.source, path).replace('/en/gamedata/', '/tw/gamedata/');
      }
      return;
    }
    if (revision !== pin.source) return;
    return nativeScriptUrl(revision, path).replace('/en/gamedata/', '/' + language + '/gamedata/');
  } catch { return; }
}

/** The bucket carries only text fields. The caller still runs the full
 * regional row and choice check against the open English section. */
export function companionRows(raw:string, id:string, part:number, path:string, language:RegionalLanguage):
    (StoryLine[] & { reflowed?:true }) | undefined {
  if (!companionTextUrl(id, part, language) || raw.length > 524288) return;
  try {
    const data = JSON.parse(raw);
    if (data.version !== 1 || data.revision !== pin.source || data.language !== language || data.package !== pin.package) return;
    const episode = data.episodes[id + '/' + part];
    const archive = id === 'act13mini' ? pin.miniRevision
      : id === 'act1sandbox' || id === 'act17d1' ? pin.archiveRevision : undefined;
    const localizedArchive = archive && (language === 'cn' ? pin.archiveChinaRevision : language === 'tw' ? pin.source : archive);
    if (!episode || episode.path !== path || episode.archiveRevision !== localizedArchive ||
        (archive && !companionSourceUrl(archive, path, language)) || !companionTextRows(episode.rows)) return;
    if (episode.reflowed === true) {
      if (!id.startsWith('uniequip_') || episode.rows.some((line:StoryLine) => line.kind !== 'narration')) return;
      return Object.assign(episode.rows, { reflowed:true as const });
    }
    return episode.rows;
  } catch { return; }
}
