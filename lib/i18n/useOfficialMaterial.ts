import { useContext, useMemo } from 'react';
import { ContentTablesContext } from '@/lib/content/context';
import type { RegionalSchedules } from '@/lib/time/regional';
import { officialBanner, officialEvent, type OfficialMaterial } from './officialMaterial';
import { SiteTextContext } from './useSiteText';

export interface OfficialNames {
  /** The language the names are in, for the `lang` of the element that prints one. */
  lang: string;
  /** An event's official name and art in the reader's language, or null to keep Global's. */
  event: (name: string) => OfficialMaterial | null;
  /** A banner's, for a banner that is the same on every server. */
  banner: (name: string) => OfficialMaterial | null;
}

/**
 * The game's own names and art in the reader's language (lib/i18n/officialMaterial.ts), from
 * the regional table the page carries. A page without that table, a language with no server
 * of its own and English all answer null, and the caller prints what it printed before.
 *
 * Like the rest of a language it arrives after the English page has drawn: the page is built
 * once, in English, and a reader of Japanese sees Global's name and poster for a moment first.
 */
export function useOfficialMaterial(): OfficialNames {
  const { lang } = useContext(SiteTextContext);
  const table = useContext(ContentTablesContext)['regional-schedules'] as RegionalSchedules | undefined;
  return useMemo(() => ({
    lang,
    event: name => officialEvent(table, lang, name),
    banner: name => officialBanner(table, lang, name),
  }), [table, lang]);
}
