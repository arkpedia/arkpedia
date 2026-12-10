import { useCallback } from 'react';
import { FACILITY_KIND_LABELS } from '@/lib/base/baseConfig';
import type { BaseNote } from '@/lib/base/note';
import { BASE_CALC_TEXT } from '@/lib/base/strings';
import type { FacilityKind } from '@/lib/base/baseTypes';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { BASE_TEXT } from './strings';

const KIND_BY_LABEL = new Map(Object.entries(FACILITY_KIND_LABELS).filter(([, label]) => label).map(([kind, label]) => [label, kind as FacilityKind]));

/**
 * A facility's name in the reader's language, from its English label ("Factory", "Dormitory 3"),
 * which stays the calculator's key. A label that is not a facility's is shown as it came.
 */
export function useFacilityName(): (label: string, kind?: FacilityKind) => string {
  const t = useSiteText(BASE_TEXT);
  return useCallback((label, kind) => {
    const [, name, n] = /^(.*?)(?: (\d+))?$/.exec(label) ?? [];
    const found = kind ?? KIND_BY_LABEL.get(name);
    if (!found || found === 'elevator') return label;
    const facility = t(`facility.${found}`);
    return n ? t('facility.numbered', { facility, n }) : facility;
  }, [t]);
}

/** Words what the calculator, the rotation check or the optimizer said (lib/base/note.ts). */
export function useBaseNote(): (line: BaseNote) => string {
  const t = useSiteText(BASE_CALC_TEXT);
  const facility = useFacilityName();
  const word = useCallback((line: BaseNote): string => t(line.key, {
    ...line.params,
    ...Object.fromEntries(Object.entries(line.rooms ?? {}).map(([name, labels]) => [name, labels.map(label => facility(label)).join(', ')])),
    ...Object.fromEntries(Object.entries(line.lists ?? {}).map(([name, items]) => [name, items.map(word).join(', ')])),
  }), [t, facility]);
  return word;
}
