import { rarityFromIconPath } from '@/lib/operators/operatorIcon';
import type { CompanionOperator, StrongholdCompanionProps } from './strongholdPage';
import type { Copier, OpeningBand } from './strongholdOpening';
import type { StrategyNudge } from './strongholdPlaybook';

type Roster = StrongholdCompanionProps['data'];

export const REGULATION = 'act3autochess';

/** Keep Alliance's existing saves readable. A new season must not resume or
 * erase marks, bans or strategy choices for an entirely different shop. */
export function runKeys(seasonId?: string) {
  const suffix = seasonId && seasonId !== 'act2autochess' ? `-${seasonId}` : '';
  return { got: 'gm-co-got' + suffix, run: 'gm-co-run' + suffix, live: 'gm-co-live' + suffix };
}

export function rosterNudge(data: Roster, leader: string | null | undefined): StrategyNudge | null {
  const selected = data.strategies.find(s => s.leader === leader);
  return selected?.alliances?.length ? { favours: selected.alliances, why: selected.effect } : null;
}

/** The two exclusions used by Regulation. Check all 21 solo modes before
 * labelling a strategy as co-op only. */
export function strategyRestriction(inactive: string[] = []) {
  if (!inactive.includes('mode_single_funny')) return null;
  return Array.from({ length: 20 }, (_, i) => 'mode_single_' + (i + 1)).every(id => inactive.includes(id))
    ? 'strategy.teamOnly' : 'strategy.noExpress';
}

/** Only endorse effects we can tie to a target. A positional, bench or
 * most-stacked effect alone doesn't identify an alliance to build toward. */
export function stackBands({ tiers, operators, alliances }: Roster): OpeningBand[] {
  // Early Regulation snapshots omit noStack on these four alliances.
  const stackable = alliances.filter(a => !(a.noStack ?? ['Assist Operator', 'Elite', 'Harmony', 'Solo'].includes(a.alliance)));
  const known = new Set(stackable.map(a => a.alliance));
  return tiers.map(tier => ({
    tier, rounds: '', blocks: [], fallback: [],
    picks: operators.filter(op => op.tier === tier).flatMap(op => {
      const targets = new Set(op.stacks?.flatMap(stack => stack.targets));
      // Older snapshots misclassified the summoned operator's grant as
      // board-wide, and treated the Add-on group as an unknown recipient.
      if (targets.has('all-active') && op.base_attribute.includes('of self and the summoned Operator')) {
        targets.delete('all-active');
        targets.add('own');
      }
      if (targets.has('addon') || (targets.has('other') && op.base_attribute.includes('to active Add-on Alliances'))) {
        targets.add('add-on');
      }
      // Variable and temporary grants have no fixed amount. Keep their full
      // conditions as text. Never count stack consumers or cap increases.
      if (/\badds? stacks (?:equal to .*? )?to |\+\d+ temporary stacks to /i.test(op.base_attribute)) {
        for (const [, alliance] of op.base_attribute.matchAll(/\[([^\]]+)\]/g)) targets.add(alliance);
        if (op.base_attribute.includes('of self')) targets.add('own');
      }
      if (targets.has('own')) for (const a of op.alliances) targets.add(a);
      const names = new Set([...targets].filter(a => known.has(a)));
      for (const a of stackable) {
        if (targets.has('all-active') || targets.has(a.alliance_type.toLowerCase())) names.add(a.alliance);
      }
      // The portrait already has the full text. Don't duplicate it in
      // every row or turn it into an editorial rating.
      const reasons = [...names].map(alliance => ({ alliance, note: '' }));
      return reasons.length ? [{ operator: op.operator, for: reasons }] : [];
    }),
  }));
}

export function stackSuggestions(bands: OpeningBand[], banned: string[], building: string[]) {
  return new Set(bands.flatMap(band => band.picks
    .filter(pick => pick.for.some(({ alliance }) => !alliance ||
      (!banned.includes(alliance) && (!building.length || building.includes(alliance)))))
    .map(pick => pick.operator)));
}

/** The board has marks, not deployment positions. Treat marked operators
 * and equipped pairs as fielded, and only credit cores already represented. */
export function harmonyCores(
  picker: StrongholdCompanionProps['picker'], counts: Map<string, number>,
  equipped: Record<string, number>, banned: string[],
): Set<string> {
  const harmony = picker.find(a => a.alliance === 'Harmony');
  const cores = new Set<string>();
  if (!harmony?.operators_to_activate || banned.includes(harmony.alliance)
    || (counts.get(harmony.alliance) ?? 0) < harmony.operators_to_activate
    || !harmony.effect.includes('+1 Operator count to all Core Alliances on field')) return cores;
  for (const { alliance, alliance_type } of picker) {
    if (alliance_type === 'Core' && !banned.includes(alliance)
      && ((counts.get(alliance) ?? 0) > 0 || equipped[alliance] > 0)) cores.add(alliance);
  }
  return cores;
}

/** Shared membership is verifiable without a reviewed list of preferred pairings. */
export function sharedAddons({ operators, alliances }: Roster, core: string, banned: string[]) {
  if (banned.includes(core)) return [];
  const members = operators.filter(op => op.alliances.includes(core));
  return alliances
    .filter(a => a.alliance_type === 'Add-on' && !['Assist Operator', 'Solo', 'Elite', ...banned].includes(a.alliance))
    .map(({ alliance }) => ({ alliance, overlap: members.filter(op => op.alliances.includes(alliance)).length }))
    .filter(a => a.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .map(a => a.alliance);
}

export function rosterBorrows(data: Roster, selected: string[], banned: string[]): CompanionOperator[] {
  const cores = selected.filter(core => !banned.includes(core));
  const addons = new Set(cores.flatMap(core => sharedAddons(data, core, banned)));
  const member = (op: CompanionOperator) => op.alliances.some(a => cores.includes(a));
  return data.operators
    .filter(op => op.icon && rarityFromIconPath(op.icon) === 6)
    // Both lists already exclude restricted alliances. One eligible membership
    // is enough, just as when marking an operator on the board.
    .filter(op => member(op) || op.alliances.some(a => addons.has(a)))
    .sort((a, b) => Number(member(b)) - Number(member(a))
      || data.tiers.indexOf(a.tier) - data.tiers.indexOf(b.tier) || a.operator.localeCompare(b.operator));
}

/** Match the actual copying attribute, never a previous season's operator name.
 * In Regulation, for example, Amiya adds stacks and Civilight Eterna no longer does. */
export function rosterCopiers(operators: CompanionOperator[]): Copier[] {
  const copiers: Copier[] = [];
  for (const { operator, base_attribute: effect } of operators) {
    if (/ahead of self has a <When Rest Phase ends> Attribute, this Operator copies it/i.test(effect)) {
      copiers.push({ operator, label: operator, does: 'restEnds',
        reads: op => op.base_attribute.startsWith('<When Rest Phase ends>') });
    } else if (/Trigger the 'When obtained' Attribute of the Operator in the tile ahead/i.test(effect)) {
      copiers.push({ operator, label: operator, does: 'obtained',
        reads: op => op.base_attribute.startsWith('<When obtained>') });
    } else if (/Operator 1 tile ahead adds Alliance stacks, \+1 additional stack each time/i.test(effect)) {
      copiers.push({ operator, label: operator, does: 'inBattle',
        reads: op => !!op.stacks?.some(s => s.cadence === 'battle') });
    }
  }
  return copiers;
}
