import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { LinkedText, type LabelPiece } from './BaseSkillText';
import { OPERATOR_TEXT } from './strings';
import { matches, type CombatKeyword } from '@/lib/operators/combatMatches';
import type { RecordTextMarks } from '@/lib/i18n/useOperatorRecordText';
import { useSiteText } from '@/lib/i18n/useSiteText';

function englishLinks(keywords: readonly CombatKeyword[]) {
  const find = matches(keywords, 'en');
  const definitions = new Map(keywords.map(entry => [entry.term, entry]));
  return (text: string) => find(text).map(({ term, start, length }) => ({
    start, length, keyword: definitions.get(term)!,
  }));
}
const Keywords = createContext(englishLinks([]));
const Marks = createContext<RecordTextMarks>(() => null);

/**
 * The keywords an operator's text explains: the record's English keywords (only those this
 * operator uses travel with its page), and `marks`, the links of its text in the reader's
 * language (useOperatorRecordText). Every page that shows translated record text passes its
 * lookups' marks; without them the translated text would lose its explanations.
 */
export function CombatKeywords({ keywords = [], marks, children }: { keywords?: readonly CombatKeyword[]; marks: RecordTextMarks; children: ReactNode }) {
  const find = useMemo(() => englishLinks(keywords), [keywords]);
  return <Keywords.Provider value={find}><Marks.Provider value={marks}>{children}</Marks.Provider></Keywords.Provider>;
}

/** An operator's game text with its keywords explained: where the game linked them in the
 *  reader's language, those links; otherwise the English keywords found in the text. */
export default function CombatText({ text, buffId, piece }: { piece?: LabelPiece; text: string | null | undefined; buffId?: string }) {
  const linked = useContext(Marks)(text, buffId);
  const find = useContext(Keywords);
  const words = useSiteText(OPERATOR_TEXT);
  if (text && linked) {
    const links = linked.marks.map(mark => ({
      start: mark.start, length: mark.length,
      keyword: {
        term: mark.term, name: mark.name,
        // As the English keywords word a term with two sides (scripts/lib/combat-keywords.mjs).
        definition: mark.enemies ? `${words('keywords.againstEnemies', { text: mark.enemies })}\n${words('keywords.onAllies', { text: mark.description })}` : mark.description,
      },
    }));
    const line = <LinkedText piece={piece} text={text} links={links} lang={linked.lang} />;
    return linked.sourceLang ? <span lang={linked.sourceLang}>{line}</span> : line;
  }
  return text ? <LinkedText piece={piece} text={text} links={find(text)} lang="en" /> : null;
}
