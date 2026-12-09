import { useCallback } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { WINDOW_LABELS, type AcquisitionKind } from '@/lib/skins/skinAvailability';
import { SKINS_TEXT } from './strings';

const WINDOW_KEYS = new Map<string, `window.${keyof typeof WINDOW_LABELS}`>(
  (Object.keys(WINDOW_LABELS) as (keyof typeof WINDOW_LABELS)[]).map(key => [WINDOW_LABELS[key], `window.${key}`]));

/** The skins catalogue, with how an outfit is had in a window and a window's label worded in
 *  the reader's language. A label the data gives (a shop batch's name) is shown as it is. */
export function useSkinText() {
  const t = useSiteText(SKINS_TEXT);
  const acquisition = useCallback((kind: AcquisitionKind) => t(`acquisition.${kind}`), [t]);
  const windowLabel = useCallback((label: string) => {
    const key = WINDOW_KEYS.get(label);
    return key ? t(key) : label;
  }, [t]);
  return { t, acquisition, windowLabel };
}
