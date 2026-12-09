import { useContext } from 'react';
import { SiteTextContext, useSiteLabel, useSiteText } from '@/lib/i18n/useSiteText';
import { navItemKey } from '@/lib/nav/strings';
import { TIER_LIST_TEXT, tierListStrings, type TierListStrings } from './strings';
import { CHART_NAME, CHART_PATH, CHART_TEXT, chartStrings, type ChartStrings } from './chartStrings';

/*
 * The makers' words in the reader's language. Every tile and control asks for them, so each
 * language's words are made once and shared: by the language's translations (none for
 * English), then its code.
 */
const ENGLISH = {};
const tierLists = new WeakMap<object, Map<string, TierListStrings>>();
const charts = new WeakMap<object, Map<string, ChartStrings>>();

function shared<T>(cache: WeakMap<object, Map<string, T>>, pack: object | null, lang: string, make: () => T): T {
  const byLang = cache.get(pack ?? ENGLISH) ?? new Map<string, T>();
  cache.set(pack ?? ENGLISH, byLang);
  const known = byLang.get(lang);
  if (known) return known;
  const made = make();
  byLang.set(lang, made);
  return made;
}

/** The Tier List maker's words in the reader's language. */
export function useTierListStrings(): TierListStrings {
  const { lang, pack } = useContext(SiteTextContext), text = useSiteText(TIER_LIST_TEXT);
  return shared(tierLists, pack, lang, () => tierListStrings(text));
}

/** The chart maker's words in the reader's language; its name is the menu's. */
export function useChartStrings(): ChartStrings {
  const { lang, pack } = useContext(SiteTextContext), text = useSiteText(CHART_TEXT), navLabel = useSiteLabel('nav');
  return shared(charts, pack, lang, () => chartStrings(text, navLabel(navItemKey(CHART_PATH), CHART_NAME)));
}
