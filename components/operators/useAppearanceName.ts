import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

/**
 * An appearance's name as the reader sees it: an outfit by its official name in their
 * language, and the base art and promotion art ("Base", "Elite 2") in the site's words.
 * The label itself stays the English key the art, chibi and price lookups use.
 */
export function useAppearanceName(): (label: string, operator: string) => string {
  const official = useOfficialRecordNames();
  const text = useSiteText(OPERATOR_TEXT);
  return (label, operator) => {
    if (label === 'Base') return text('credits.short.Base');
    const elite = /^Elite ([12])$/.exec(label);
    if (elite) return text('statsPanel.elite', { elite: elite[1] });
    return official.outfitName({ name: label, model: operator });
  };
}
