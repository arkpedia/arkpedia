import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_CHIBI_TEXT } from './chibiStrings';

/**
 * The voice languages records name (voice pack labels and `characterVoices` keys), each
 * with its message. A label outside this list, such as a single Chinese dialect, is
 * shown as the record names it.
 */
const LANGUAGES = {
  Japanese: 'voiceLanguage.japanese',
  Chinese: 'voiceLanguage.chinese',
  English: 'voiceLanguage.english',
  Korean: 'voiceLanguage.korean',
  Mandarin: 'voiceLanguage.mandarin',
  'Regional Chinese': 'voiceLanguage.regionalChinese',
  Cantonese: 'voiceLanguage.cantonese',
  Collaboration: 'voiceLanguage.collaboration',
  Russian: 'voiceLanguage.russian',
  Italian: 'voiceLanguage.italian',
  Spanish: 'voiceLanguage.spanish',
  German: 'voiceLanguage.german',
  French: 'voiceLanguage.french',
} as const;

/**
 * A voice language as the reader sees it. The label itself stays the record's English
 * key, which filters, language codes and the URL use. "English & Spanish" names each part.
 */
export function useVoiceLanguageName(): (label: string) => string {
  const text = useSiteText(OPERATOR_CHIBI_TEXT);
  const one = (part: string) => Object.hasOwn(LANGUAGES, part) ? text(LANGUAGES[part as keyof typeof LANGUAGES]) : part;
  return label => label.split(' & ').map(one).join(' & ');
}
