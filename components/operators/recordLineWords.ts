import { useMemo } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { readFileUnlock, readPrerequisite, readUpgrade } from '@/lib/operators/recordLines';
import { useClassWord } from './classStrings';
import { OPERATOR_TEXT } from './strings';

/** How the page names what a record line mentions: the operator, and its skills and talents by
 *  their English names (each falls back to that English). */
export interface RecordLineNames {
  operator: (english: string) => string;
  skill: (english: string) => string;
  talent: (english: string) => string;
}

/**
 * An operator record's fixed lines in the reader's language (lib/operators/recordLines.ts).
 * A line no pattern reads prints as the record wrote it.
 */
export function useRecordLineWords(names: RecordLineNames) {
  const text = useSiteText(OPERATOR_TEXT);
  const classWord = useClassWord();
  return useMemo(() => ({
    prerequisite(english: string): string {
      const line = readPrerequisite(english);
      if (line.kind === 'text') return line.text;
      const params = { name: line.name ? names.operator(line.name) : '', elite: line.elite ?? 0, level: line.level };
      if (line.name) return text(line.elite == null ? 'promotion.level' : 'promotion.eliteLevel', params);
      return text(line.elite == null ? 'promotion.levelOnly' : 'promotion.eliteLevelOnly', params);
    },
    upgrade(english: string): string {
      return readUpgrade(english).map(line => {
        switch (line.kind) {
          case 'attributes': return text('promotion.attributes');
          case 'range': return text('promotion.range');
          case 'trait': return text('promotion.trait');
          case 'modules': return text('promotion.modules');
          case 'dp': return text('promotion.dp', { amount: line.amount });
          case 'block': return text('promotion.block', { amount: line.amount });
          case 'skill': return text('promotion.skill', { name: names.skill(line.name) });
          case 'talent': return text('promotion.talent', { name: names.talent(line.name) });
          case 'improved': return text('promotion.improved', { name: names.talent(line.name) });
          case 'becomes': return text('promotion.becomes', { from: names.talent(line.from), to: names.talent(line.to) });
          case 'text': return line.text;
        }
      }).join(' ');
    },
    unlock(english: string): string {
      const line = readFileUnlock(english);
      switch (line.kind) {
        case 'trust': return text('files.unlock.trust', { trust: line.trust });
        case 'elite': return text('files.unlock.elite', { elite: line.elite });
        case 'default': return text('files.unlock.default');
        case 'obtain': return text('files.unlock.obtain');
        case 'form': return text('files.unlock.form', { form: classWord(line.form) });
        case 'trustWith': return text(line.atLeast ? 'files.unlock.trustWith' : 'files.unlock.trustWithExactly', { trust: line.trust, operator: names.operator(line.operator) });
        case 'text': return line.text;
      }
    },
  }), [text, classWord, names]);
}
