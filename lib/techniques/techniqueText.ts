/** The content release and the app can be updated independently. Keep each
 * corrected definition with the exact older wording from published records. */
export const TECHNIQUE_TEXT = {
  'Standard Fragility': {
    field: 'definition',
    previous: 'Increases all types of damage taken by a certain amount (cannot stack, only highest applies).',
    current: 'Increases Physical, Arts and True damage taken by the stated amount. Only the strongest effect of this type applies.',
  },
  Frighten: {
    field: 'definition',
    previous: 'Disarms the enemy being blocked, making them unable to attack.',
    current: 'Blocked enemies cannot perform normal attacks.',
  },
  Levitate: {
    field: 'definition',
    previous: 'Unable to move, attack, or use special abilities, becomes an aerial enemy. Enemies with weight 3 or above gets half the levitation time.',
    current: 'The target becomes airborne and cannot move, attack or use skills. Duration is halved if Weight is greater than 3.',
  },
  'Cold / Freeze': {
    field: 'definition',
    previous: 'After being hit by two Cold or one Freeze, become frozen. Unable to move, attack, or use special skills, -15 RES.',
    current: 'Cold reduces ASPD by 30. Applying Cold again while it lasts causes Frozen. Frozen enemies cannot move, attack or use skills and have -15 RES.',
  },
  Stun: {
    field: 'definition',
    previous: 'Unable to move, attack, or use special abilities, can remove Low-Hovering statuses.',
    current: 'Stunned units cannot move, block, attack or use skills. Stun can also end Low-Altitude Hovering.',
  },
  'Status Resistance': {
    field: 'definition',
    previous: 'Reduces the duration of negative statuses received by 50%.',
    current: 'Reduces the duration of Stun, Cold and Frozen by 50%. Removes 1 stack of Paralysis every 5s. The same effect does not stack.',
  },
  Weightless: {
    field: 'definition',
    previous: 'Lowers weight of enemies by 1, cannot be stacked.',
    current: 'Reduces Weight by 1 level. Effects of the same name do not stack.',
  },
  'Elemental Damage': {
    field: 'umbrella',
    previous: 'Explodes for 1000 Elemental Damage to Normal and 2000 to Elites and Leaders.',
    current: 'Elemental Injury triggers a burst at 1000 buildup on normal and Elite enemies, or 2000 on bosses. The effect depends on the injury type.',
  },
} as const;

export function currentTechniqueText(name: string, field: 'definition' | 'umbrella', english: string): string {
  if (!Object.hasOwn(TECHNIQUE_TEXT, name)) return english;
  const entry = TECHNIQUE_TEXT[name as keyof typeof TECHNIQUE_TEXT];
  return entry.field === field && entry.previous === english ? entry.current : english;
}
