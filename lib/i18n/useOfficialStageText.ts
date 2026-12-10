import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { officialNameLanguage } from './officialRecordNames';
import { loadOfficialStageText, loadStageDescriptions, officialStageTextPath, stageDescriptionsPath, type OfficialNamedText, type OfficialStageTextSlice, type StageDescriptionsFile } from './officialStageText';
import { useOfficialRecordNames } from './useOfficialRecordNames';
import { SiteTextContext } from './useSiteText';

export interface OfficialStageText {
  /** The language the text is in, for `lang` on the element that prints it. */
  lang: string;
  /** Whether the text has arrived, or there is none to fetch. */
  ready: boolean;
  /** A chapter's, event's or mode's name by its content id, or null to keep English. */
  content: (id: string | null | undefined) => string | null;
  /** A storyline heading's name by the stage list's group id: a side-story line's name, or a
   *  main story act's title (the page words "Main Story" around it). */
  storyline: (groupId: string | null | undefined) => string | null;
  /** A map tile's name and description by tile key. */
  tile: (key: string | null | undefined) => OfficialNamedText | null;
  /** A device's or supplied operator's name and description by its key. */
  device: (key: string | null | undefined) => OfficialNamedText | null;
  /** Whether a content's stages have a descriptions file: false where the names file says not,
   *  null while it has not arrived or predates the list (then the file is asked for). */
  described: (contentId: string | null | undefined) => boolean | null;
}

/* One download per file for the whole visit. */
const loads = new Map<string, Promise<OfficialStageTextSlice | null>>();
const descriptionLoads = new Map<string, Promise<StageDescriptionsFile | null>>();
const own = <V,>(object: Record<string, V> | undefined, key: string | null | undefined) => (object && key && Object.hasOwn(object, key) ? object[key] : null);

/**
 * The game's own chapter, event and mode names, storyline headings, map tiles and devices in
 * the reader's language (lib/i18n/officialStageText.ts). Only Japanese, Korean and Simplified
 * Chinese fetch anything; every other language, and English, answers null and the caller prints
 * the English. Call it once per page or list and hand the lookups down. Display only: never a
 * link, a key, a sort, a search or an asset path.
 */
export function useOfficialStageText(): OfficialStageText {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = officialNameLanguage(lang);
  const url = official ? contentUrl(officialStageTextPath(official)) : null;
  const [loaded, setLoaded] = useState<{ url: string; slice: OfficialStageTextSlice | null } | null>(null);
  useEffect(() => {
    if (!official || !url) return;
    let current = true;
    let load = loads.get(url);
    if (!load) { load = loadOfficialStageText(url, official); loads.set(url, load); }
    load.then(found => { if (current) setLoaded({ url, slice: found }); });
    return () => { current = false; };
  }, [official, url]);
  const ready = !url || loaded?.url === url;
  const slice = loaded?.url === url && loaded.slice?.lang === official ? loaded.slice : null;
  return useMemo(() => ({
    lang, ready,
    content: id => own(slice?.contents, id),
    storyline: groupId => own(slice?.storylines, groupId),
    tile: key => own(slice?.tiles, key),
    device: key => own(slice?.devices, key),
    described: contentId => (!contentId ? false : slice?.described ? slice.described.includes(contentId) : null),
  }), [slice, lang, ready]);
}

/**
 * One stage's description in the reader's language, from its content's file, or null to keep
 * the English. Only the file of the stage on screen is fetched, once the names file
 * (`stageText`, the caller's useOfficialStageText) has said that content has one.
 */
export function useStageDescription(slug: string, contentId: string | null | undefined, stageText: OfficialStageText): { lang: string; text: string } | null {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = officialNameLanguage(lang);
  const wanted = stageText.ready && stageText.described(contentId) !== false;
  const url = official && contentId && wanted ? contentUrl(stageDescriptionsPath(official, contentId)) : null;
  const [loaded, setLoaded] = useState<{ url: string; file: StageDescriptionsFile | null } | null>(null);
  useEffect(() => {
    if (!official || !url || !contentId) return;
    let current = true;
    let load = descriptionLoads.get(url);
    if (!load) { load = loadStageDescriptions(url, official, contentId); descriptionLoads.set(url, load); }
    load.then(found => { if (current) setLoaded({ url, file: found }); });
    return () => { current = false; };
  }, [official, url, contentId]);
  const text = loaded?.url === url && loaded.file?.lang === official ? own(loaded.file.descriptions, slug) : null;
  return useMemo(() => (text ? { lang, text } : null), [text, lang]);
}

/** A content's name as a page prints it, and the language it is in (undefined while English). */
export type ContentNameLookup = (id: string | null | undefined, english: string) => { name: string; lang: string | undefined };

/**
 * A chapter's, event's or mode's name for a card or a row: the client's by the content id,
 * else an event's from the regional table by its English name (useOfficialRecordNames, which
 * the pages read before this file existed), else the English. Call it once per component.
 */
export function useOfficialContentNames(): ContentNameLookup {
  const text = useOfficialStageText();
  const names = useOfficialRecordNames();
  return useCallback((id, english) => {
    const own = text.content(id) ?? names.event(english);
    return own ? { name: own, lang: text.lang } : { name: english, lang: undefined };
  }, [text, names]);
}
