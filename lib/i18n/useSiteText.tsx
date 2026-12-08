import { createContext, useCallback, useContext } from 'react';
import { formatMessage, SOURCE_LANGUAGE, textKey, type Messages, type TextCatalogue, type TextParams } from './siteText';

/** The reader's language and its translations by message address. English has no pack: it is
 *  the catalogues themselves. */
export interface SiteTextState {
  lang: string;
  pack: Readonly<Record<string, string>> | null;
  /** The language's own name, where it is not English: what the picker calls it. */
  name?: string;
  /** Shown through a preview link, which lasts for this tab: the language may not be offered yet. */
  preview?: boolean;
}

const ENGLISH: SiteTextState = { lang: SOURCE_LANGUAGE, pack: null };
export const SiteTextContext = createContext<SiteTextState>(ENGLISH);

export type SiteText<M extends Messages> = (key: keyof M & string, params?: TextParams) => string;

/**
 * A feature's text in the reader's language: `const t = useSiteText(CHROME_TEXT)`, then
 * `t('settings.title')`. A message with no translation, or whose translation cannot be read,
 * is the English.
 */
export function useSiteText<M extends Messages>(catalogue: TextCatalogue<M>): SiteText<M> {
  const { lang, pack } = useContext(SiteTextContext);
  return useCallback((key, params) => {
    const english = catalogue.messages[key];
    const translated = pack?.[textKey(catalogue.feature, key)];
    if (translated !== undefined) {
      try { return formatMessage(translated, params, lang); } catch { /* A stored translation that is not a message: the English stands. */ }
    }
    return formatMessage(english, params, SOURCE_LANGUAGE);
  }, [catalogue, lang, pack]);
}

/** The locale dates are written in for the reader's language. English keeps the site's
 *  day-month-year order. */
export function useSiteLocale(): string {
  const { lang } = useContext(SiteTextContext);
  if (lang === SOURCE_LANGUAGE) return 'en-GB';
  // A code the browser cannot read as a locale would make every date on the page throw.
  try { return Intl.DateTimeFormat.supportedLocalesOf(lang).length ? lang : 'en-GB'; } catch { return 'en-GB'; }
}

/**
 * Text whose English is data rather than a catalogue entry in the component's own file: a
 * menu label the owner may have renamed. Answers the translation stored at `key`, or the
 * English handed in. The pack only carries a translation made from the English now shown.
 */
export function useSiteLabel(feature: string): (key: string, english: string) => string {
  const { pack } = useContext(SiteTextContext);
  return useCallback((key, english) => pack?.[textKey(feature, key)] ?? english, [feature, pack]);
}
