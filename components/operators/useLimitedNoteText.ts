import { useCallback } from 'react';
import type { ScheduledLimitedNote } from '@/lib/gacha/limitedSchedule';
import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

/** A Limited operator's note (scheduledLimitedNote) in the reader's language:
 *  "Festival — est. 42 days until next rerun". */
export function useLimitedNoteText(): (note: ScheduledLimitedNote) => string {
  const timingLabel = useTimingLabel();
  const text = useSiteText(OPERATOR_TEXT);
  return useCallback((note) => {
    const type = text(`limited.${note.type}`);
    if (!note.until) return type;
    const qualifier = timingLabel(note.releaseTiming);
    const label = qualifier ? [type, qualifier].join(' · ') : type;
    const kind = note.until.kind === 'scheduledRerun' && qualifier && note.releaseTiming !== 'confirmed' ? 'rerun' : note.until.kind;
    return text(`limited.note.${kind}`, { type: label, count: note.until.days });
  }, [text, timingLabel]);
}
