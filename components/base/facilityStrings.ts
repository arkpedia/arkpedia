import { useCallback } from 'react';
import { defineText } from '@/lib/i18n/siteText';
import { useSiteText } from '@/lib/i18n/useSiteText';

/**
 * The base's rooms by kind: part of the `base` feature (BASE_TEXT joins it in), kept apart so
 * an operator's base skills can name their room without the Base page's whole catalogue.
 */
export const BASE_FACILITY_TEXT = defineText('base', 'Base', {
  // Facilities by kind. A numbered one is "Factory 2", "Dormitory 3".
  'facility.controlCenter': 'Control Center',
  'facility.dormitory': 'Dormitory',
  'facility.receptionRoom': 'Reception Room',
  'facility.workshop': 'Workshop',
  'facility.office': 'Office',
  'facility.trainingRoom': 'Training Room',
  'facility.tradingPost': 'Trading Post',
  'facility.factory': 'Factory',
  'facility.powerPlant': 'Power Plant',
  'facility.numbered': '{facility} {n}',
});

/** The English room names operator records give their base skills, by kind. */
const BY_RECORD_NAME = {
  'Control Center': 'facility.controlCenter',
  Dormitory: 'facility.dormitory',
  'Reception Room': 'facility.receptionRoom',
  Workshop: 'facility.workshop',
  Office: 'facility.office',
  'Training Room': 'facility.trainingRoom',
  'Trading Post': 'facility.tradingPost',
  Factory: 'facility.factory',
  'Power Plant': 'facility.powerPlant',
} as const;

/** `facilityWord('Control Center')` → 制御中枢 in Japanese; a name not listed prints as it came. */
export function useFacilityWord() {
  const text = useSiteText(BASE_FACILITY_TEXT);
  return useCallback(<E extends string | null | undefined>(english: E): string | E =>
    (english && Object.hasOwn(BY_RECORD_NAME, english) ? text(BY_RECORD_NAME[english as keyof typeof BY_RECORD_NAME]) : english), [text]);
}
