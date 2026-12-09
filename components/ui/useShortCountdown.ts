import { useCallback } from 'react';
import { countdownParts } from '@/lib/maps/mapProjection';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from './strings';

export type CountdownForm = 'full' | 'largest';

/** The time until `startTime` in the reader's language: "20d 5h", "5h 12m", "12m" in full,
 *  or only its largest unit ("20d") where a badge is small. */
export function useShortCountdown(): (startTime: string, now: number, form: CountdownForm) => string {
  const t = useSiteText(COMMON_TEXT);
  return useCallback((startTime, now, form) => {
    const parts = countdownParts(startTime, now);
    if (!parts) return t('countdown.short.now');
    if ('days' in parts) return form === 'full' ? t('countdown.short.days', parts) : t('countdown.short.daysOnly', parts);
    if ('hours' in parts) return form === 'full' ? t('countdown.short.hours', parts) : t('countdown.short.hoursOnly', parts);
    return t('countdown.short.minutes', parts);
  }, [t]);
}
