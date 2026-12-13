import { Fragment } from 'react';
import type { LabelPiece } from '@/components/operators/BaseSkillText';
import CombatText, { CombatKeywords } from '@/components/operators/CombatText';
import type { QuotedPassage } from '@/lib/i18n/useQuotedEffects';
import { markSynergyKeyword } from './MatchText';

/** Each Module effect or promotion phase is its own editable passage. Keep
 * separators outside those elements so a selection resolves to the donor
 * line. Highlights count from the start of the quote, tooltips from each
 * passage, and a repeated term still has only one trigger in the quote. */
export default function QuotedText({ quote, piece, keyword }: {
  quote: QuotedPassage; piece?: LabelPiece; keyword?: string | null;
}) {
  const { text, linked, parts } = quote;
  if (!parts.length) return piece || linked.marks.length
    ? <CombatKeywords marks={() => linked}><CombatText text={text} piece={piece} /></CombatKeywords>
    : markSynergyKeyword(text, keyword ?? null);

  const used = new Set<string>();
  return <>{parts.map(({ start, end, lang, bind }, index) => {
    const value = text.slice(start, end);
    const marks = linked.marks.flatMap(mark => {
      if (mark.start < start || mark.start + mark.length > end || used.has(mark.term)) return [];
      used.add(mark.term);
      return [{ ...mark, start: mark.start - start }];
    });
    const local: LabelPiece | undefined = piece && ((word, offset, tip) => piece(word, offset + start, tip));
    return <Fragment key={index}>
      {index > 0 && text.slice(parts[index - 1].end, start)}
      <span ref={bind} lang={lang}>{piece || linked.marks.length
        ? <CombatKeywords marks={() => ({ lang: linked.lang, marks })}><CombatText text={value} piece={local} /></CombatKeywords>
        : markSynergyKeyword(value, keyword ?? null)}</span>
    </Fragment>;
  })}</>;
}
