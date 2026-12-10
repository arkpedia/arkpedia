import { useContext, useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import type { OperatorFile } from '@/lib/operators/operatorStats';
import type { OperatorVoiceLine } from '@/lib/operators/operatorVoices';
import { loadOperatorStory, operatorStoryId, operatorStoryLanguage, operatorStoryPath, type OperatorStoryFile } from './officialOperatorStory';
import { SiteTextContext } from './useSiteText';

/** One row of an info block as printed: `key` is the record's English label, for React keys and lookups. */
export interface StoryInfoRow { key: string; label: string; value: string; lang?: string }
/** A voice line as printed; `lang` is set where the title and text are the client's. */
export type StoryVoiceLine = OperatorVoiceLine & { lang?: string };

export interface OperatorStoryLookups {
  /** The language the text is in, for `lang` on the element that prints it; null while English. */
  lang: string | null;
  /** The profile (the record's `review.official`), with the language it is in where it is the client's. */
  profile: (english: string) => { text: string; lang?: string };
  /** An info block's rows: the client's labels and values where every row paired, else the record's. */
  info: (block: 'basicInfo' | 'physicalExam', english: Record<string, string>) => StoryInfoRow[];
  /** A file's title and text in the client's words, by the record's title, else the record's. */
  file: (file: OperatorFile) => { title: string; text: string; lang?: string };
  /** A voice set's lines with the client's titles and text where they paired. `set` is the
   *  outfit set's id, or null for the operator's own lines. */
  voiceLines: (set: string | null, lines: OperatorVoiceLine[]) => StoryVoiceLine[];
}

const loads = new Map<string, Promise<OperatorStoryFile | null>>();
const ownKey = <V,>(object: Record<string, V> | undefined, key: string | null | undefined) => (object && key && Object.hasOwn(object, key) ? object[key] : undefined);

export function operatorStoryLookups(file: OperatorStoryFile | null): OperatorStoryLookups {
  const lang = file?.lang ?? null;
  return {
    lang,
    profile: english => (file?.profile ? { text: file.profile, lang: lang ?? undefined } : { text: english }),
    info: (block, english) => {
      const entries = Object.entries(english);
      const own = file?.[block];
      // Every row or none: a block half in one language would put one client's label over another's value.
      if (!own || own.length !== entries.length) return entries.map(([key, value]) => ({ key, label: key, value }));
      return entries.map(([key], i) => ({ key, label: own[i][0], value: own[i][1], lang: lang ?? undefined }));
    },
    file: english => {
      const own = ownKey(file?.files, english.section);
      return own ? { title: own.title || english.section, text: own.text || english.description, lang: lang ?? undefined } : { title: english.section, text: english.description };
    },
    voiceLines: (set, lines) => {
      const own = ownKey(file?.voices, set ?? file?.id);
      if (!own) return lines;
      return lines.map(line => {
        const words = ownKey(own, line.id);
        return words && line.text ? { ...line, title: words.title || line.title, text: words.text, lang: lang ?? undefined } : line;
      });
    },
  };
}

/**
 * An operator's story text in the reader's language, from the release's file for that
 * operator and language. Only Japanese, Korean and Simplified Chinese fetch anything, once
 * per file for the visit; every lookup takes the record's English and returns it unchanged
 * while the file loads, when it fails, and for every item the file lacks.
 */
export function useOperatorStory(internalName: string | null | undefined): OperatorStoryLookups {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = operatorStoryLanguage(lang);
  const id = operatorStoryId(internalName);
  const url = official && id ? contentUrl(operatorStoryPath(official, id)) : null;
  const [file, setFile] = useState<OperatorStoryFile | null>(null);
  useEffect(() => {
    setFile(null);
    if (!official || !id || !url) return;
    let current = true;
    let load = loads.get(url);
    if (!load) { load = loadOperatorStory(url, official, id, { local: process.env.NODE_ENV === 'development' }); loads.set(url, load); }
    load.then(found => { if (current) setFile(found); });
    return () => { current = false; };
  }, [official, id, url]);
  return useMemo(() => operatorStoryLookups(file && file.lang === official && file.id === id ? file : null), [file, official, id]);
}
