import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { fullOrShortName, loadOfficialNames, officialNameLanguage, officialNamesPath, type OfficialNameSlice } from './officialRecordNames';
import { SOURCE_LANGUAGE } from './siteText';
import { SiteTextContext } from './useSiteText';

export interface OfficialRecordNames {
  /** The language the names are in, for the `lang` of the element that prints one. */
  lang: string;
  /** An operator's official name in the reader's language, by the site's name, or null to keep English. */
  operator: (name: string | null | undefined) => string | null;
  /** An outfit's, by its skin id. */
  outfit: (skinId: string | null | undefined) => string | null;
  /** An outfit's, by its operator and English name, for a record with no skin id. */
  outfitByName: (model: string | null | undefined, name: string | null | undefined) => string | null;
  /** A branch's, by the site's branch name. */
  branch: (name: string | null | undefined) => string | null;
  /** An event's, by the site's name ("[Side Story] Code of Brawl") or the short form a page prints
   *  ("Code of Brawl"). A short form names the first run, never a rerun. */
  event: (name: string | null | undefined) => string | null;
  /** A banner's, for a banner that is one banner on every server; by full or short name too. */
  banner: (name: string | null | undefined) => string | null;
  /* The name to print: the official one, else the English one given. */
  operatorName: (name: string) => string;
  outfitName: (outfit: { name: string; model?: string | null; skinId?: string | null }) => string;
  branchName: (name: string) => string;
  eventName: (name: string) => string;
  bannerName: (name: string) => string;
}

/* One download per file for the whole visit. */
const loads = new Map<string, Promise<OfficialNameSlice | null>>();
/* A key the file has, never one the object inherits ("constructor"). */
const own = (names: Record<string, string> | undefined, key: string | null | undefined) => (names && key && Object.hasOwn(names, key) ? names[key] : null);

function lookups(lang: string, names: OfficialNameSlice | null): OfficialRecordNames {
  const operator = (name: string | null | undefined) => own(names?.operators, name);
  const outfit = (skinId: string | null | undefined) => own(names?.outfits, skinId);
  const outfitByName = (model: string | null | undefined, name: string | null | undefined) => (model && name ? own(names?.outfitNames, `${model} / ${name}`) : null);
  const branch = (name: string | null | undefined) => own(names?.branches, name);
  const event = fullOrShortName(names?.events);
  const banner = fullOrShortName(names?.banners);
  return {
    lang, operator, outfit, outfitByName, branch, event, banner,
    operatorName: name => operator(name) ?? name,
    eventName: name => event(name) ?? name,
    bannerName: name => banner(name) ?? name,
    outfitName: ({ name, model, skinId }) => outfit(skinId) ?? outfitByName(model, name) ?? name,
    branchName: name => branch(name) ?? name,
  };
}

const OfficialRecordNamesContext = createContext<OfficialRecordNames>(lookups(SOURCE_LANGUAGE, null));

/**
 * Loads the reader's language's names once for the whole visit (pages/_app.tsx, inside the
 * content release's context), so a page and every card on it read the same copy and a
 * navigation does not start from English again. Only Japanese, Korean and Simplified Chinese
 * fetch anything (lib/i18n/officialRecordNames.ts).
 */
export function OfficialRecordNamesProvider({ children }: { children: ReactNode }) {
  const { lang } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = officialNameLanguage(lang);
  const url = official ? contentUrl(officialNamesPath(official)) : null;
  const [slice, setSlice] = useState<OfficialNameSlice | null>(null);
  useEffect(() => {
    if (!official || !url) return;
    let current = true;
    let load = loads.get(url);
    if (!load) { load = loadOfficialNames(url, official); loads.set(url, load); }
    load.then(found => { if (current) setSlice(found); });
    return () => { current = false; };
  }, [official, url]);
  const value = useMemo(() => lookups(lang, slice && slice.lang === official ? slice : null), [slice, official, lang]);
  return <OfficialRecordNamesContext.Provider value={value}>{children}</OfficialRecordNamesContext.Provider>;
}

/**
 * The game's own operator, outfit and branch names in the reader's language. Every other
 * language, and English, answers null and the caller prints the English name. Like the rest of
 * a language the names arrive after the English page has drawn. Display only: never a link, a
 * key, a sort or a filter.
 */
export function useOfficialRecordNames(): OfficialRecordNames {
  return useContext(OfficialRecordNamesContext);
}
