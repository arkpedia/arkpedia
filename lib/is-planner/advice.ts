import { beneficiaries } from './teamPlan';
import type { RouteStatus } from './guide';
import type { Ending } from './runTypes';
import { missingRoles, type SquadOperator } from './squad';

export interface AdviceBook {
  squads: { id: string; name: string; description: string }[];
  endings: Ending[];
  operations: { id: string; name: string; kind: string; floors: string[]; description?: string; threats: string[] }[];
}

export interface Offer {
  id: string;
  name: string;
  description?: string;
  icon?: string;
}

const ingot = { id: 'rogue_6_gold', name: 'Originium Ingot' };

export function rewardCatalogue(artifacts: Offer[] = [], movement: Offer[] = [], parts: Offer[] = []): Offer[] {
  return [...artifacts, ...movement, ...parts, ingot];
}

// Standard class tickets appear as offers only, separate from the
// collectibles catalogue and any operators subsequently offered.
export const vouchers = Object.entries({
  pioneer: 'Vanguard', warrior: 'Guard', tank: 'Defender', sniper: 'Sniper',
  caster: 'Caster', support: 'Supporter', medic: 'Medic', special: 'Specialist',
}).map(([key, profession]) => ({ id: 'rogue_6_recruit_ticket_' + key, profession, name: profession + ' Rec. Voucher' }));

export function voucherFit(profession: string, operators: SquadOperator[], recruited: string[]) {
  const pool = operators.filter(op => op.profession === profession && !recruited.includes(op.id));
  const needs = missingRoles(operators, recruited).filter(role => pool.some(role.covers)).map(role => role.need);
  const present = operators.filter(op => op.profession === profession && recruited.includes(op.id));
  if (needs.length) return { rank: 3, label: 'Look for ' + needs.slice(0, 2).join(' or ') + ' · check Hope' };
  if (present.length) return { rank: 1, label: 'Check promotion eligibility · ' + present.map(op => op.name).join(', ') };
  return { rank: 1, label: 'No tracked gap for this class · consider conserving the voucher' };
}

// EN roguelike_topic_table.json, details.rogue_6.recruitGrps.
// Exclude the separate two-ticket Support Operation groups.
export const openings = [
  { name: 'First Move Advantage', classes: ['Vanguard', 'Sniper', 'Specialist'] },
  { name: 'Steady Win', classes: ['Defender', 'Caster', 'Sniper'] },
  { name: 'Overcoming Your Weaknesses', classes: ['Guard', 'Supporter', 'Medic'] },
  { name: 'Flexible Deployment', classes: ['Vanguard', 'Supporter', 'Specialist'] },
  { name: 'Indestructible', classes: ['Defender', 'Caster', 'Medic'] },
  { name: 'As Your Heart Desires', classes: [] },
];

const puppet = (id: string) => /^rogue_6_relic_legacy_11[45]$/.test(id);

export function recruitFit(op: SquadOperator, operators: SquadOperator[], recruited: string[], relics: Offer[]) {
  const needs = missingRoles(operators, recruited).filter(row => row.covers(op)).map(row => row.need);
  const buffs = relics.filter(item => classMatch(item.description ?? '', op.profession) ||
    (op.branch && item.description?.includes(op.branch + ' Operator')) ||
    ((puppet(item.id) || /^rogue_6_relic_fight_[12]$/.test(item.id)) && beneficiaries(item, [op]).length));
  return { needs, buffs, owned: recruited.includes(op.id) };
}

function classMatch(effect: string, profession: string) {
  return effect.split(/[^a-z]+/i).some(word => word === profession || word === profession + 's');
}

// These are ordering rules, not estimates of in-game value. Treat a route
// conflict as a veto even if the item also grants a useful combat bonus.
export function rewardFit(item: Offer, team: SquadOperator[], owned: string[], route?: RouteStatus) {
  const links = route?.steps.flatMap(step => step.items.filter(link => link.id === item.id)) ?? [];
  const effect = item.description ?? '';
  const reason = (rank: number, label: string) => ({ rank, label });
  if (item.id === ingot.id) return reason(1, 'Take for purchases at the next trader');
  if (/^rogue_6_scrap_[GP]_/.test(item.id)) return reason(1, effect || 'Check free Receptacle space');
  if (owned.includes(item.id)) return reason(-2, 'Already owned');
  if (links.some(link => link.kind === 'avoid')) return reason(-1, 'Avoid for ' + route?.ending.name);
  if (links.length) {
    const optional = links.every(link => link.kind === 'optional');
    const satisfied = route?.steps.some(step => step.done && step.items.some(link => link.id === item.id));
    if (satisfied) return reason(2, 'Route step already covered');
    return reason(optional ? 4 : 6, (optional ? 'Optional for ' : 'Needed for ') + route?.ending.name);
  }
  if (item.id === 'rogue_6_relic_final_3') return reason(-1, 'Reconcile only · allied HP penalty');
  if (item.id === 'rogue_6_relic_final_1' || item.id === 'rogue_6_relic_final_2') {
    return reason(0, 'Reshape lead · raises deployment costs');
  }
  if (/^rogue_6_scrap_M_/.test(item.id)) return reason(3, 'Adds a movement option');
  if (item.id === 'rogue_6_relic_fight_1' || item.id === 'rogue_6_relic_fight_2') {
    const high = item.id.endsWith('_1');
    const attackers = beneficiaries(item, team);
    const side = high ? 'high ground' : 'ground';
    const names = attackers.slice(0, 3).map(op => op.name).join(', ');
    // Deployment order and damage are not observable from the roster.
    return reason(attackers.length ? 3 + attackers.length / (attackers.length + 1) : 1,
      '300% on first hit · ' + side + (names ? ' · ' + attackers.length + (attackers.length === 1 ? ' likely attacker · ' : ' likely attackers · ') + names : ' · no tracked attackers'));
  }
  if (item.id === 'rogue_6_relic_assign_6') {
    const target = team.find(op => ['Nowell', 'Ukusik'].includes(op.name));
    if (target) return reason(4.5, 'Check promotion for ' + target.name + ' · heals grant 2 SP');
  }
  if (puppet(item.id)) {
    const skills = team.filter(op => op.controlSkills?.length).map(op => op.name + ' ' + op.controlSkills!.join('/'));
    if (skills.length) return reason(4, 'Stun, Freeze or Bind · check ' + skills.slice(0, 3).join(', '));
  }
  const damage = effect.match(/^All enemies take \+(\d+)% (Arts|Physical) damage/i);
  if (damage) {
    const sources = beneficiaries(item, team);
    const estimate = Number(damage[1]) * sources.length;
    return reason(estimate ? 3 + estimate / (estimate + 100) : 1, '+' + damage[1] + '% ' + damage[2] +
      (sources.length ? ' · likely sources include ' + sources.slice(0, 3).map(op => op.name).join(', ') : ' · check your damage mix'));
  }
  const matched = team.filter(op => classMatch(effect, op.profession) || op.branch && effect.includes(op.branch + ' Operator'));
  if (matched.length) return reason(4, 'Class match · ' + matched.map(op => op.name).join(', '));
  if (/\b(?:Vanguard|Guard|Defender|Sniper|Caster|Medic|Supporter|Specialist)s?\b/.test(effect)) {
    return reason(0, 'Check class requirements');
  }
  if (/Hope \+|\+\d+ Hope/.test(effect)) return reason(3, 'Helps fund recruitment or promotion');
  if (/Squad Size Limit|Deployment Limit/.test(effect)) return reason(3, 'Adds squad or deployment capacity');
  if (/all (?:allied|operators)|allies/i.test(effect)) return reason(2, 'Squad-wide effect');
  return reason(1, effect || 'No recorded effect');
}

export function budget(balance: string, cost: string, currency: string) {
  if (!/^\d+$/.test(balance) || !/^\d+$/.test(cost)) return '';
  const left = Number(balance) - Number(cost);
  return left < 0 ? 'Short by ' + -left + ' ' + currency : left + ' ' + currency + ' left';
}

export function sales(parts: Offer[], counts: Record<string, number>) {
  return parts.filter(item => counts[item.id] > 0).map(item => {
    const count = counts[item.id];
    const candidate = item.id === 'rogue_6_scrap_G_08';
    const reason = candidate ? 'Low-value native Part. Sell first for space.' :
      item.id === 'rogue_6_scrap_G_07' ? 'Gains value as you acquire Parts. Keep while it grows.' :
      item.id.includes('_P_') ? 'Check the Conceptual activation condition before selling.' :
      'Check its effect and current sale value before trading.';
    return { item, count, candidate, reason };
  }).sort((a, b) => Number(b.candidate) - Number(a.candidate));
}
