import type { Skill, SkillLevel } from './operatorTypes';

export type SkillTiming = { kind: 'duration' | 'effect' | 'instant' | 'ammo'; seconds?: number };

/**
 * What the skill panel's last metric shows. Kinds, not words: the page turns them into
 * the reader's language, so nothing here is English text.
 */
export type SkillTimingDisplay = {
  label: 'duration' | 'targetEffect';
  value: { seconds: number } | { word: 'passive' | 'ammo' | 'instant' } | { shown: string };
};

export function getSkillTiming(level: SkillLevel | undefined, skill: Skill | undefined, timing?: SkillTiming | null): SkillTimingDisplay {
  const raw = String(level?.duration ?? skill?.duration ?? '').trim();
  const duration = (value: SkillTimingDisplay['value']): SkillTimingDisplay => ({ label: 'duration', value });
  // Preserve curated infinite/passive durations; a -1 game duration alone is ambiguous.
  if (/∞|infinite|unlimited/i.test(raw)) return duration({ shown: '∞' });
  if (raw && Number.isFinite(Number(raw)) && Number(raw) > 0) return duration({ seconds: Number(raw) });
  if (/(?:unlimited|infinite|indefinite) duration|lasts indefinitely/i.test(level?.description ?? '')) return duration({ shown: '∞' });
  if (/passive/i.test(skill?.activationType ?? '')) return duration({ word: 'passive' });
  if (timing?.kind === 'effect') return { label: 'targetEffect', value: { seconds: timing.seconds ?? 0 } };
  if (timing?.kind === 'duration') return duration({ seconds: timing.seconds ?? 0 });
  if (timing?.kind === 'ammo') return duration({ word: 'ammo' });
  if (timing?.kind === 'instant') return duration({ word: 'instant' });
  return duration({ shown: raw && !/^[–—-]$/.test(raw) ? raw : '—' });
}
