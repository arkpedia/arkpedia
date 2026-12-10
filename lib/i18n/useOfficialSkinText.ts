import { useContext, useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { seriesKey } from '@/lib/skins/skinSeriesConfig';
import { loadOfficialSkinText, officialSkinTextPath, skinTextLanguage, type OfficialSkinTextSlice } from './officialSkinText';
import { SiteTextContext } from './useSiteText';

export interface OfficialSkinText {
  /** The language the text is in, for `lang` on the element that prints it. */
  lang: string;
  /** An outfit's blurb in the reader's language, by its skin id, or null to keep the record's English. */
  description: (skinId: string | null | undefined) => string | null;
  /** An outfit's collection line ("Test Collection/Newsgirl"), by its skin id, or null. */
  code: (skinId: string | null | undefined) => string | null;
  /** A series' name, by the site's series in any of its spellings ("0011/Yun", "0011 Yun"), or
   *  null. A label only: the filter, the address and the search keep the site's series. */
  series: (series: string | null | undefined) => string | null;
}

/* One download per file for the whole visit. */
const loads = new Map<string, Promise<OfficialSkinTextSlice | null>>();

export function skinTextLookups(lang: string, slice: OfficialSkinTextSlice | null): OfficialSkinText {
  const series = new Map(Object.entries(slice?.series ?? {}).map(([name, own]) => [seriesKey(name), own]));
  const outfit = (skinId: string | null | undefined) => (slice && skinId && Object.hasOwn(slice.outfits, skinId) ? slice.outfits[skinId] : null);
  return {
    lang,
    description: skinId => outfit(skinId)?.description ?? null,
    code: skinId => outfit(skinId)?.code ?? null,
    series: name => (name ? series.get(seriesKey(name)) ?? null : null),
  };
}

/**
 * The outfit text of the reader's language, fetched by the component that prints it (the skin
 * dialog, the /skins series filter, the Skin Planner's details), once per visit. Only Japanese,
 * Korean and Simplified Chinese fetch anything; every other language, and the time before the
 * file arrives or after it fails, answers null and the caller prints the record's English.
 */
export function useOfficialSkinText(): OfficialSkinText {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = skinTextLanguage(lang);
  const url = official ? contentUrl(officialSkinTextPath(official)) : null;
  const [slice, setSlice] = useState<OfficialSkinTextSlice | null>(null);
  useEffect(() => {
    if (!official || !url) return;
    let current = true;
    let load = loads.get(url);
    if (!load) { load = loadOfficialSkinText(url, official); loads.set(url, load); }
    load.then(found => { if (current) setSlice(found); });
    return () => { current = false; };
  }, [official, url]);
  return useMemo(() => skinTextLookups(lang, slice && slice.lang === official ? slice : null), [slice, official, lang]);
}
