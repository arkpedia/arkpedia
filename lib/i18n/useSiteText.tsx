import { createContext, useCallback, useContext } from 'react';
import type { TranslationIndex } from './review/index';
import { formatMessage, SOURCE_LANGUAGE, textKey, type Messages, type TextCatalogue, type TextParams } from './siteText';

/** The reader's language and its translations by message address. English has no pack: it is
 *  the catalogues themselves. */
export interface SiteTextState {
  lang: string;
  pack: Readonly<Record<string, string>> | null;
  /** A fresh pack is still being verified. Leave the reader on English meanwhile. */
  checkingLanguage?: boolean;
  /** The language's own name, where it is not English: what the picker calls it. */
  name?: string;
  /** Shown through a preview link, which lasts for this tab: the language may not be offered yet. */
  preview?: boolean;
  version?: string;
  changedRecords?: string[];
  reporting?: boolean;
  index?: TranslationIndex;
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
  const { lang, pack, index } = useContext(SiteTextContext);
  return useCallback((key, params) => {
    const english = catalogue.messages[key];
    const address = textKey(catalogue.feature, key);
    const translated = pack?.[address];
    if (translated !== undefined) {
      try {
        const result = formatMessage(translated, params, lang);
        index?.record('site', address, english, translated, result);
        return result;
      } catch { /* A stored translation that is not a message: the English stands. */ }
    }
    const result = formatMessage(english, params, SOURCE_LANGUAGE);
    index?.record('site', address, english, '', result);
    return result;
  }, [catalogue, lang, pack, index]);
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
  const { pack, index } = useContext(SiteTextContext);
  return useCallback((key, english) => {
    const address = textKey(feature, key);
    const value = pack?.[address];
    index?.record('site', address, english, value ?? '', value ?? english);
    return value ?? english;
  }, [feature, pack, index]);
}
