import { useCallback } from 'react';
import { defineText } from '@/lib/i18n/siteText';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CLASS_ORDER } from '@/lib/operators/classOrder';

/**
 * The eight operator classes in the reader's language: part of the `operators` feature, kept
 * in a file of its own so the roster, synergies and other pages can word a class without the
 * operator page's whole catalogue. The English names stay the records' keys (filters, URLs,
 * icon paths); only what is printed changes.
 */
export const OPERATOR_CLASS_TEXT = defineText('operators', 'Operators', {
  'class.Vanguard': 'Vanguard',
  'class.Guard': 'Guard',
  'class.Defender': 'Defender',
  'class.Sniper': 'Sniper',
  'class.Caster': 'Caster',
  'class.Medic': 'Medic',
  'class.Supporter': 'Supporter',
  'class.Specialist': 'Specialist',
});

type ClassName = (typeof CLASS_ORDER)[number];
const isClass = (name: string): name is ClassName => (CLASS_ORDER as readonly string[]).includes(name);

/** `classWord('Caster')` → 術師 in Japanese; any other value prints as it came. */
export function useClassWord() {
  const text = useSiteText(OPERATOR_CLASS_TEXT);
  return useCallback(<E extends string | null | undefined>(english: E): string | E =>
    (english && isClass(english) ? text(`class.${english}`) : english), [text]);
}
