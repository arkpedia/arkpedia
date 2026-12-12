import { useCallback } from 'react';
import type { LimitedNote } from '@/lib/gacha/limitedRerunNotes';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

/** A Limited operator's note (limitedOperatorNote) in the reader's language:
 *  "Festival — est. 42 days until next rerun". */
export function useLimitedNoteText(): (note: LimitedNote) => string {
  const text = useSiteText(OPERATOR_TEXT);
  return useCallback((note) => {
    const type = text(`limited.${note.type}`);
    return note.until ? text(`limited.note.${note.until.kind}`, { type, count: note.until.days }) : type;
  }, [text]);
}
