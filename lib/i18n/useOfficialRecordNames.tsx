import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { loadOfficialNames, officialNameLanguage, officialNamesPath, type OfficialNameSlice } from './officialRecordNames';
import { SOURCE_LANGUAGE } from './siteText';
import { SiteTextContext } from './useSiteText';

export interface OfficialRecordNames {
  /** The language the names are in, for the `lang` of the element that prints one. */
  lang: string;
  /** An operator's official name in the reader's language, by the site's name, or null to keep English. */
  operator: (name: string | null | undefined) => string | null;
  /** An outfit's, by its skin id. An outfit with no skin id keeps English. */
  outfit: (skinId: string | null | undefined) => string | null;
  /** A branch's, by the site's branch name. */
  branch: (name: string | null | undefined) => string | null;
}

/* One download per file for the whole visit. */
const loads = new Map<string, Promise<OfficialNameSlice | null>>();
/* A key the file has, never one the object inherits ("constructor"). */
const own = (names: Record<string, string> | undefined, key: string | null | undefined) => (names && key && Object.hasOwn(names, key) ? names[key] : null);

function lookups(lang: string, names: OfficialNameSlice | null): OfficialRecordNames {
  return {
    lang,
    operator: name => own(names?.operators, name),
    outfit: skinId => own(names?.outfits, skinId),
    branch: name => own(names?.branches, name),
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
