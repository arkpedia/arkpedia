import { useCallback } from 'react';
import type { ReleaseTiming } from '@/lib/time/releaseTiming';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from './strings';

/** How sure a date is, in the reader's language ("Datamined", "Estimated"), or null where
 *  it is confirmed and needs no word. */
export function useTimingQualifier(): (timing: ReleaseTiming) => string | null {
  const t = useSiteText(COMMON_TEXT);
  return useCallback((timing: ReleaseTiming) => timing === 'confirmed' ? null : t(`timing.${timing}`), [t]);
}
