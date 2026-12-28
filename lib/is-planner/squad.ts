import { guideOrder, type GuideContext } from './guideNotes';

export interface SquadOperator {
  id: string;
  name: string;
  profession: string;
  rarity: number;
  branch?: string;
  position?: string;
  controlSkills?: string[];
  tags?: string[];
  icon?: string;
  portraits: string[];
}

// Transparent coverage rules, not an estimate of the player's account,
// promotions, voucher availability or Hope cost.
const priorities = [
  { need: 'Healing', reason: 'Sustain the frontline between waves.', covers: (op: SquadOperator) =>
    op.profession === 'Medic' && op.branch !== 'Incantation Medic' || op.branch === 'Guardian',
    names: ['Perfumer', 'Ansel', 'Gummy', 'Spot', 'Sussurro', 'Ptilopsis', 'Saria'] },
  { need: 'Lane holding', reason: 'Block multiple enemies while ranged units clear the wave.', covers: (op: SquadOperator) =>
    op.profession === 'Defender' || op.branch === 'Centurion',
    names: ['Spot', 'Cuora', 'Gummy', 'Popukar', 'Specter', 'Mudrock'] },
  { need: 'DP generation', reason: 'Get your first blockers and damage dealers out sooner.', covers: (op: SquadOperator) =>
    op.tags?.includes('DP-Recovery'), names: ['Myrtle', 'Fang', 'Ines', 'Scavenger', 'Courier'] },
  { need: 'Anti-air', reason: 'Prioritize flying enemies before they reach the objective.', covers: (op: SquadOperator) =>
    op.branch === 'Marksman', names: ['Kroos', 'May', 'Kroos the Keen Glint', 'Exusiai'] },
  { need: 'Arts damage', reason: 'Add a source of damage against high DEF.', covers: (op: SquadOperator) =>
    op.profession === 'Caster' || op.branch === 'Arts Fighter',
    names: ['Click', 'Steward', 'Amiya', 'Mousse', 'Eyjafjalla', 'Goldenglow'] },
  { need: 'Control', reason: 'Slow or interrupt enemies to buy more time for damage.', covers: (op: SquadOperator) =>
    op.tags?.includes('Slow') || op.tags?.includes('Crowd-Control'),
    names: ['Orchid', 'Podenco', 'May', 'Click', 'Texas', 'Suzuran', 'Projekt Red'] },
  { need: 'Fast redeployment', reason: 'Cover leaks and interrupt threats far from your frontline.', covers: (op: SquadOperator) =>
    op.tags?.includes('Fast-Redeploy'), names: ['Gravel', 'Projekt Red', 'Jaye', 'Ines', 'Texas the Omertosa'] },
];

export function missingRoles(operators: SquadOperator[], recruited: string[]) {
  const team = operators.filter(op => recruited.includes(op.id));
  return priorities.filter(row => !team.some(row.covers));
}

export function recruitment(operators: SquadOperator[], recruited: string[], voucher = '', run?: GuideContext) {
  const team = operators.filter(op => recruited.includes(op.id));
  const pool = operators.filter(op => !recruited.includes(op.id) && (!voucher || voucher === op.profession));
  return priorities.flatMap(({ need, reason, covers, names }) => {
    const covered = team.some(covers);
    const shortlist = names.flatMap(name => pool.find(op => op.name === name) ?? []);
    const candidates = [...shortlist, ...pool.filter(op => covers(op) && !shortlist.includes(op))
      .sort((a, b) => a.rarity - b.rarity || a.name.localeCompare(b.name))];
    if (run) candidates.sort(guideOrder(run));
    const picks = candidates.slice(0, 3);
    return picks.length ? [{ need, reason, covered, picks }] : [];
  }).sort((a, b) => Number(a.covered) - Number(b.covered));
}
