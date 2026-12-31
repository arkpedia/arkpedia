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

/** Explicit labels for comparing dates. Keep the basis of an estimate visible,
 * including when a regional forecast borrows Global dates. */
export function useTimingLabel() {
  const t = useSiteText(COMMON_TEXT);
  return useCallback((timing: ReleaseTiming | null | undefined) => {
    if (!timing) return null;
    if (timing === 'cn-estimate') return t('timing.estimatedCn');
    if (timing === 'global-fallback') return t('timing.estimatedGlobal');
    return t(`timing.${timing}`);
  }, [t]);
}
