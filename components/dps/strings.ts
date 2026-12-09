import { defineText } from '@/lib/i18n/siteText';

/**
 * The DPS Calculator's own text: its page, the comparison and its charts, the build editor,
 * the deployment timeline and Survival.
 *
 * Records stay as they come: operator, skill, talent, module and enemy names, and an enemy
 * form's or phase's name from the enemy's own data. Numbers are written by the page (fmt in
 * ComparisonPlot.tsx) and handed in as values, already formatted. The model's own notes, the
 * ones lib/dps writes about a source or a build, are in lib/dps/strings.ts.
 */
export const DPS_TEXT = defineText('dps', 'DPS Calculator', {
  // A skill's rank: "Lv 7", and a mastery "M3".
  'rank.level': 'Lv {level}',
  'rank.mastery': 'M{level}',
});

export type DpsKey = keyof typeof DPS_TEXT.messages;
