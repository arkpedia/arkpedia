import { useCallback, useMemo } from 'react';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useClassWord } from '@/components/operators/classStrings';
import { operatorSearchMatcher } from '@/lib/operators/operatorSearch';
import type { PlannerOperatorSummary } from '@/lib/operators/operatorTypes';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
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

/** Share the same names, aliases and ranking across both planner modes. */
export function usePlannerOperatorSearch(operators: PlannerOperatorSummary[], query: string) {
  const official = useOfficialRecordNames();
  const classWord = useClassWord();
  const searching = Boolean(query.trim());
  const { aliases, loading } = useOperatorSearchCatalogue(searching);
  const rank = useMemo(() => {
    if (!searching) return operatorSearchMatcher(query);
    const searchAliases = new Map(aliases);
    for (const operator of operators) {
      const translated = official.operator(operator.name);
      if (translated) searchAliases.set(operator.name, [...(aliases.get(operator.name) ?? []), translated]);
    }
    return operatorSearchMatcher(query, searchAliases);
  }, [operators, query, aliases, official, searching]);
  return { official, classWord, rank, searchLoading: loading || (searching && !official.ready) };
}
