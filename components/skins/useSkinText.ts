import { useCallback } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { skinAcquisition } from '@/lib/skins/skinSource';
import type { Skin } from '@/lib/skins/skinTypes';
import { WINDOW_LABELS, type SkinWindow } from '@/lib/skins/skinAvailability';
import { SKINS_TEXT } from './strings';

const WINDOW_KEYS = new Map<string, `window.${keyof typeof WINDOW_LABELS}`>(
  (Object.keys(WINDOW_LABELS) as (keyof typeof WINDOW_LABELS)[]).map(key => [WINDOW_LABELS[key], `window.${key}`]));

/** The skins catalogue, with how an outfit is had in a window and a window's label worded in
 *  the reader's language. A label the data gives (a shop batch's name) is shown as it is. */
export function useSkinText() {
  const t = useSiteText(SKINS_TEXT);
  const acquisition = useCallback(({ kind, label }: SkinWindow, skin: Skin) => {
    // The window kind groups event shops, logins and missions together as
    // rewards. State the precise method when the schedule identifies it.
    if (kind === 'reward' && label === WINDOW_LABELS.exchange) return t('window.exchange');
    if (kind === 'reward' && label === WINDOW_LABELS.login) return t('window.login');
    if (kind === 'reward' && label === WINDOW_LABELS.missions) return t('window.missions');
    // Regional schedules can confirm the dates of an Expected release
    // without supplying a more specific window label (e.g. a CC exchange).
    if (kind === 'reward' && skinAcquisition(skin) === 'exchange') return t('window.exchange');
    return t(`acquisition.${kind}`);
  }, [t]);
  const windowLabel = useCallback((label: string) => {
    const key = WINDOW_KEYS.get(label);
    return key ? t(key) : label;
  }, [t]);
  return { t, acquisition, windowLabel };
}
