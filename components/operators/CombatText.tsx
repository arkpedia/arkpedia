import { createContext, useContext, type ReactNode } from 'react';
import BaseSkillText, { LinkedText } from './BaseSkillText';
import { OPERATOR_TEXT } from './strings';
import type { BaseSkillKeyword } from '@/lib/operators/operatorTypes';
import type { RecordTextMarks } from '@/lib/i18n/useOperatorRecordText';
import { useSiteText } from '@/lib/i18n/useSiteText';

const Keywords = createContext<readonly BaseSkillKeyword[]>([]);
const Marks = createContext<RecordTextMarks>(() => null);

/**
 * The keywords an operator's text explains: the record's English keywords (only those this
 * operator uses travel with its page), and `marks`, the links of its text in the reader's
 * language (useOperatorRecordText). Every page that shows translated record text passes its
 * lookups' marks; without them the translated text would lose its explanations.
 */
export function CombatKeywords({ keywords = [], marks, children }: { keywords?: readonly BaseSkillKeyword[]; marks: RecordTextMarks; children: ReactNode }) {
  return <Keywords.Provider value={keywords}><Marks.Provider value={marks}>{children}</Marks.Provider></Keywords.Provider>;
}

/** An operator's game text with its keywords explained: where the game linked them in the
 *  reader's language, those links; otherwise the English keywords found in the text. */
export default function CombatText({ text, buffId }: { text: string | null | undefined; buffId?: string }) {
  const linked = useContext(Marks)(text, buffId);
  const keywords = useContext(Keywords);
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
    return <LinkedText text={text} links={links} lang={linked.lang} />;
  }
  return <BaseSkillText text={text} keywords={keywords} />;
}
