import { useMemo } from 'react';
import { useSiteLocale } from './useSiteText';

// Existing offline-event records and the Admin form use English country names.
const LEGACY_CODES = new Map(Object.entries({
  germany: 'DE',
  indonesia: 'ID',
  japan: 'JP',
  malaysia: 'MY',
  singapore: 'SG',
  'south korea': 'KR',
  taiwan: 'TW',
  thailand: 'TH',
  'united kingdom': 'GB',
  'united states': 'US',
  usa: 'US',
}));

export function countryLabels(locale: string): (country: string) => string {
  // Preserve the supplied English labels, such as "USA", for the source language.
  if (/^en(?:-|$)/i.test(locale)) return country => country;
  try {
    const names = new Intl.DisplayNames(locale, { type: 'region', fallback: 'none' });
    return country => {
      const value = country.trim();
      const code = LEGACY_CODES.get(value.toLowerCase()) ?? (/^[A-Za-z]{2}$/.test(value) ? value.toUpperCase() : undefined);
      return code && code !== 'ZZ' ? names.of(code) ?? country : country;
    };
  } catch {
    // Older browsers and invalid locales retain the stored label.
    return country => country;
  }
}

export function useCountryLabel(): (country: string) => string {
  const locale = useSiteLocale();
  return useMemo(() => countryLabels(locale), [locale]);
}
