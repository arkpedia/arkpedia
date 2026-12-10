import { useCallback, useMemo } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { StageVariant } from '@/lib/stages/stageTypes';
import { STAGES_TEXT } from './strings';

type Key = keyof typeof STAGES_TEXT.messages;
const has = (key: string): key is Key => Object.hasOwn(STAGES_TEXT.messages, key);

/**
 * The stages catalogue, with the area's vocabulary worded in the reader's language: a stage's
 * type, a Terminal mode, a form's name, an enemy rank, a weekday. A word the catalogue does not
 * know (a kind new to the data) is shown as the data has it.
 */
export function useStageText() {
  const t = useSiteText(STAGES_TEXT);
  const word = useCallback((prefix: string, id: string, fallback: string = id) => {
    const key = `${prefix}.${id}`;
    return has(key) ? t(key) : fallback;
  }, [t]);
  /** A form's name: the pipeline's own label ("Variation 2") where it gives one. */
  const variant = useCallback((v: StageVariant | null | undefined): string | null => {
    if (!v) return null;
    if (v.label) return v.label;
    const key = `variant.${v.kind}`;
    return has(key) ? t(key) : v.kind.replace(/_/g, ' ') || null;
  }, [t]);
  return useMemo(() => ({
    t,
    type: (stageType: string) => word('type', stageType),
    mode: (kind: string) => word('mode', kind),
    /** A mode's initials, for the three known by them, else null. */
    modeShort: (kind: string): string | null => (has(`modeShort.${kind}`) ? t(`modeShort.${kind}` as Key) : null),
    navKind: (kind: string, fallback: string) => word('navKind', kind, fallback),
    variant,
    variantShort: (v: StageVariant | null | undefined) => (v && has(`variantShort.${v.kind}`) ? t(`variantShort.${v.kind}` as Key) : variant(v)),
    /** What the base form of a family is called, which is not always "Normal". */
    baseForm: (kinds: (string | null | undefined)[]) => t(kinds.some((k) => k === 'variation') ? 'baseForm.variation'
      : kinds.some((k) => k && TRIAL_KINDS.has(k)) ? 'baseForm.trial' : 'baseForm.normal'),
    rank: (rank: string) => word('rank', rank),
    weekday: (day: string) => word('weekday', day),
    /** A weekday's three letters, as the schedule strip shows it. */
    weekdayShort: (day: string) => word('weekdayShort', day, day.slice(0, 3)),
    /** A weekday inside a sentence. */
    weekdayInline: (day: string) => word('weekdayInline', day, day.toLowerCase()),
  }), [t, word, variant]);
}

/** A Trials for Navigator trial's base form is the game's Basic Trial. */
const TRIAL_KINDS = new Set(['orientation_trial', 'spectacular_trial', 'ultimate_trial']);
