import { useContext, useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { enemyRacesPath, enemyTextPath, enemyTextSlug, loadOfficialEnemyFile, loadOfficialEnemyRaces, officialAbilities, type OfficialEnemyFile, type OfficialEnemyRaces } from './officialEnemyText';
import { officialNameLanguage } from './officialRecordNames';
import { SiteTextContext } from './useSiteText';

export interface OfficialEnemyText {
  /** The language the text is in, for the `lang` of the element that prints it. */
  lang: string;
  /** The enemy's description in the reader's language, or null to keep English. */
  description: string | null;
  /** The enemy's ability lines, for a record of `count` lines: all of them, in the record's order,
   *  or null to keep English. */
  abilities: (count: number) => string[] | null;
}

export interface OfficialEnemyRaceNames {
  /** The language the names are in, for `lang`. */
  lang: string;
  /** A race's name, by the site's (English) race name, or null to keep English. */
  race: (name: string | null | undefined) => string | null;
}

/* One download per file for the whole visit: reopening an enemy reads the same copy. */
const enemyLoads = new Map<string, Promise<OfficialEnemyFile | null>>();
const raceLoads = new Map<string, Promise<OfficialEnemyRaces | null>>();

/**
 * One enemy's handbook text in the reader's language (lib/i18n/officialEnemyText.ts): only that
 * enemy's small file is fetched, and only in Japanese, Korean or Simplified Chinese. Pass null until
 * a record is shown. Every other language, and English, answers null and the caller prints the
 * record's English. Display only: never a key, a filter, a sort, or what the page reads facts from.
 */
export function useOfficialEnemyText(slug: string | null): OfficialEnemyText {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = officialNameLanguage(lang);
  const fileSlug = enemyTextSlug(slug);
  const url = official && fileSlug ? contentUrl(enemyTextPath(official, fileSlug)) : null;
  const [loaded, setLoaded] = useState<{ url: string; file: OfficialEnemyFile | null } | null>(null);
  useEffect(() => {
    if (!official || !fileSlug || !url) return;
    let current = true;
    let load = enemyLoads.get(url);
    if (!load) { load = loadOfficialEnemyFile(url, official, fileSlug); enemyLoads.set(url, load); }
    load.then(file => { if (current) setLoaded({ url, file }); });
    return () => { current = false; };
  }, [official, fileSlug, url]);
  const file = loaded && loaded.url === url && loaded.file?.lang === official && loaded.file.slug === fileSlug ? loaded.file : null;
  return useMemo(() => ({
    lang,
    description: file?.description ?? null,
    abilities: (count: number) => officialAbilities(file, count),
  }), [file, lang]);
}

/**
 * The races' names in the reader's language, from a small file per language, for the pages that
 * print a race (the handbook's record and its race chips). Pass `wanted` false until then. The
 * chip's value, and every filter, stays the English name.
 */
export function useOfficialEnemyRaces(wanted: boolean): OfficialEnemyRaceNames {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = officialNameLanguage(lang);
  const url = official && wanted ? contentUrl(enemyRacesPath(official)) : null;
  const [loaded, setLoaded] = useState<{ url: string; races: OfficialEnemyRaces | null } | null>(null);
  useEffect(() => {
    if (!official || !url) return;
    let current = true;
    let load = raceLoads.get(url);
    if (!load) { load = loadOfficialEnemyRaces(url, official); raceLoads.set(url, load); }
    load.then(races => { if (current) setLoaded({ url, races }); });
    return () => { current = false; };
  }, [official, url]);
  const races = loaded && loaded.url === url && loaded.races?.lang === official ? loaded.races.races : null;
  return useMemo(() => ({
    lang,
    race: (name: string | null | undefined) => (races && name && Object.hasOwn(races, name) ? races[name] : null),
  }), [races, lang]);
}
