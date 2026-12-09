import { useCallback } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { wordPhrase, type Phrase } from '@/lib/planner/phrase';
import { PLANNER_TEXT } from './strings';

/** The planner's text in the reader's language: `t` for its own messages, `say` for a phrase a
 *  helper in lib/planner handed back. */
export function usePlannerText() {
  const t = useSiteText(PLANNER_TEXT);
  const say = useCallback((phrase: Phrase) => wordPhrase(phrase, t), [t]);
  return { t, say };
}
