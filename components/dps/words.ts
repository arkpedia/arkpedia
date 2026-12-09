import { useMemo } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { DPS_TEXT } from './strings';

/** The DPS Calculator's words for values the model hands over as numbers or kinds. */
export function useDpsWords() {
  const t = useSiteText(DPS_TEXT);
  return useMemo(() => ({
    t,
    /** A skill rank: 7 → "Lv 7", 10 → "M3". */
    rankLabel: (rank: number) => rank > 7 ? t('rank.mastery', { level: rank - 7 }) : t('rank.level', { level: rank }),
  }), [t]);
}
