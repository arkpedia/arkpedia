import { useContext, useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { loadOfficialEnemyText, officialAbilities, officialEnemyTextPath, type OfficialEnemyTextSlice } from './officialEnemyText';
import { officialNameLanguage } from './officialRecordNames';
import { SiteTextContext } from './useSiteText';

export interface OfficialEnemyText {
  /** The language the text is in, for the `lang` of the element that prints it. */
  lang: string;
  /** An enemy's description in the reader's language, by the site's slug, or null to keep English. */
  description: (slug: string | null | undefined) => string | null;
  /** An enemy's ability lines, for a record of `count` lines: all of them, in the record's order,
   *  or null to keep English. */
  abilities: (slug: string | null | undefined, count: number) => string[] | null;
  /** A race's name, by the site's (English) race name, or null to keep English. */
  race: (name: string | null | undefined) => string | null;
}

/* One download per file for the whole visit. */
const loads = new Map<string, Promise<OfficialEnemyTextSlice | null>>();
const own = <T,>(object: Record<string, T> | undefined, key: string | null | undefined) => (object && key && Object.hasOwn(object, key) ? object[key] : null);

/**
 * The game's own handbook text for enemies in the reader's language (lib/i18n/officialEnemyText.ts).
 * Only Japanese, Korean and Simplified Chinese fetch anything, and only once `wanted` (a caller that
 * prints enemy text); every other language, and English, answers null and the caller prints the
 * record's English. The text arrives after the English page has drawn. Display only: never a key,
 * a filter, a sort, or what the page reads facts from.
 */
export function useOfficialEnemyText(wanted: boolean): OfficialEnemyText {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = officialNameLanguage(lang);
  const url = official && wanted ? contentUrl(officialEnemyTextPath(official)) : null;
  const [loaded, setLoaded] = useState<{ url: string; slice: OfficialEnemyTextSlice | null } | null>(null);
  useEffect(() => {
    if (!official || !url) return;
    let current = true;
    let load = loads.get(url);
    if (!load) { load = loadOfficialEnemyText(url, official); loads.set(url, load); }
    load.then(found => { if (current) setLoaded({ url, slice: found }); });
    return () => { current = false; };
  }, [official, url]);
  const slice = loaded && loaded.url === url && loaded.slice?.lang === official ? loaded.slice : null;
  return useMemo(() => ({
    lang,
    description: slug => own(slice?.enemies, slug)?.description ?? null,
    abilities: (slug, count) => officialAbilities(own(slice?.enemies, slug), count),
    race: name => own(slice?.races, name),
  }), [slice, lang]);
}
