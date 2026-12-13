import { fetchAsset } from '@/lib/assets/assetRetry';

/** Endfield's combat records belong to the same release as the maker.
 * Keep the detailed text out of both makers' initial page props. */
export const ENDFIELD_PREVIEWS = '/endfield-operator-previews.json';
export const SKILL_KINDS = ['basic', 'battle', 'combo', 'ultimate'] as const;
export type EndfieldSkillKind = typeof SKILL_KINDS[number];
export interface EndfieldDetails {
  profession: string;
  element: string;
  stats: { level: number; hp: number; atk: number; strength: number; agility: number; intellect: number; will: number };
  skills: { id: string; kind: EndfieldSkillKind; name: string; description: string; level: number }[];
}

export type EndfieldPreviews = Record<string, EndfieldDetails>;

const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const label = (value: unknown) => typeof value === 'string' && !!value.trim();

export function isEndfieldDetails(value: unknown): value is EndfieldDetails {
  if (!value || typeof value !== 'object') return false;
  const { profession, element, stats, skills } = value as Partial<EndfieldDetails>;
  return label(profession) && label(element) && !!stats &&
    [stats.level, stats.hp, stats.atk, stats.strength, stats.agility, stats.intellect, stats.will].every(positive) &&
    Array.isArray(skills) && skills.length === SKILL_KINDS.length && SKILL_KINDS.every(kind =>
      skills.some(skill => skill?.kind === kind && positive(skill.level) && label(skill.id) && label(skill.name) && label(skill.description)));
}

/** One shared request per catalogue, including rapid keyboard navigation.
 * Failed requests can be retried. A late response never replaces a newer release. */
let current: { url: string; result: Promise<EndfieldPreviews>; data?: EndfieldPreviews } | undefined;
export function cachedEndfieldPreviews(url: string) {
  return current?.url === url ? current.data : undefined;
}
export function loadEndfieldPreviews(url: string): Promise<EndfieldPreviews> {
  if (current?.url === url) return current.result;
  const result = fetchAsset(url).then(async response => {
    if (!response.ok) throw new Error('Endfield previews unavailable');
    const previews: unknown = await response.json();
    if (!previews || typeof previews !== 'object' || Array.isArray(previews)) throw new Error('Invalid Endfield previews');
    if (current?.result === result) current.data = previews as EndfieldPreviews;
    return previews as EndfieldPreviews;
  });
  current = { url, result };
  result.catch(() => { if (current?.result === result) current = undefined; });
  return result;
}
