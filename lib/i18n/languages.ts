/** A language code as the site stores it: `ja`, `zh-CN`, `pt-BR`. */
export const LANGUAGE_CODE = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/;

export interface KnownLanguage {
  code: string;
  /** Its name in English, for Admin. */
  name: string;
  /** Its own name, which is what a reader's language picker shows. */
  nativeName: string;
}

/**
 * The languages Admin offers when one is added, so nobody types a code or a native name by
 * hand. Not a limit: any valid code can be added with names typed in.
 */
export const KNOWN_LANGUAGES: readonly KnownLanguage[] = [
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'pt-BR', name: 'Portuguese (Brazil)', nativeName: 'Português (Brasil)' },
  { code: 'pt-PT', name: 'Portuguese (Portugal)', nativeName: 'Português (Portugal)' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
];

/** The languages with an AI translation shipped in the app, to start a language from
 *  (lib/i18n/starter). Every string of one arrives marked as AI text nobody has checked. */
export const STARTER_LANGUAGES: readonly string[] = [
  'ja', 'ko', 'zh-CN', 'zh-TW', 'fr', 'ru',
  'de', 'es', 'pt-BR', 'pt-PT', 'it', 'vi', 'th', 'id', 'ms', 'hi',
];
