import { fetchAsset } from '../assets/githubRetry.mjs';
import type { OfficialNameLanguage } from '@/lib/i18n/officialRecordNames';

export interface MedalWords {
  name?: string;
  description?: string;
  requirement?: string;
}

export interface MedalText {
  medals: Record<string, MedalWords>;
  sets: Record<string, MedalWords>;
  categories: Record<string, MedalWords>;
}

export interface OfficialMedalText extends MedalText {
  version: 1;
  lang: OfficialNameLanguage;
}

export const officialMedalTextPath = (lang: OfficialNameLanguage) => `/official-medal-text-${lang}.json`;

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const words = (value: unknown, fields: string[]) => object(value) && Object.keys(value).length > 0
  && Object.entries(value).every(([field, text]) => fields.includes(field) && typeof text === 'string' && !!text.trim());
const wordMap = (value: unknown, fields: string[]) => object(value) && Object.values(value).every(record => words(record, fields));

export function validMedalText(value: unknown): value is MedalText {
  return object(value)
    && wordMap(value.medals, ['name', 'description', 'requirement'])
    && wordMap(value.sets, ['name', 'description'])
    && wordMap(value.categories, ['name']);
}

function validOfficialMedalText(value: unknown, lang: OfficialNameLanguage): value is OfficialMedalText {
  return object(value) && value.version === 1 && value.lang === lang && validMedalText(value);
}

export function medalWords(index: Record<string, MedalWords> | undefined, id: string): MedalWords | undefined {
  return index && Object.hasOwn(index, id) ? index[id] : undefined;
}

const loads = new Map<string, Promise<OfficialMedalText | null>>();
export function loadOfficialMedalText(url: string, lang: OfficialNameLanguage): Promise<OfficialMedalText | null> {
  const cached = loads.get(url);
  if (cached) return cached;
  const request = (async () => {
    try {
      const response = await fetchAsset(url);
      if (!response.ok) return null;
      const data: unknown = await response.json();
      return validOfficialMedalText(data, lang) ? data : null;
    } catch { return null; }
  })();
  loads.set(url, request);
  // A network failure must not prevent a retry when the dialog is reopened.
  void request.then(data => { if (!data) loads.delete(url); });
  return request;
}
