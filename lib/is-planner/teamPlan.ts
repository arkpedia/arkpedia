import type { SquadOperator as Op } from './squad';
import { guideOrder, type GuideContext } from './guideNotes';
import type { Offer } from './advice';

// Arkpedia shortlists, based on the EN boss objectives. Names within a
// slot are alternatives for a job, never a claim of identical skill kits.
const roles = {
  dp: ['Early DP', 'Ines', 'SilverAsh the Reignfrost', 'Myrtle', 'Fang', 'Texas'],
  block: ['Hold the lane', 'Cuora', 'Mechanist', 'Hoshiguma the Breacher', 'Gummy', 'Spot', 'Saria'],
  waves: ['Clear waves', "Wiš'adel", 'Popukar', 'Shirayuki', 'Mizuki'],
  arts: ['Arts damage', 'Goldenglow', 'Click', 'Amiya', 'Steward'],
  sustain: ['Sustain', 'Ansel', "Kal'tsit Esperanta", 'Ukusik', 'Sussurro', 'Perfumer', 'Ptilopsis', 'Nightingale'],
  group: ['Group healing', 'Ptilopsis', 'Perfumer', 'Nightingale'],
  air: ['Anti-air', 'May', 'Kroos', 'Exusiai'],
  slow: ['Slow or interrupt', 'Gnosis', 'Tragodia', 'Orchid', 'Suzuran', 'Podenco', 'Click'],
  ground: ['Ground damage', 'Mizuki', "Ch'en the Dawnstreak", 'Leizi the Thunderbringer', 'SilverAsh', 'Specter', 'Popukar'],
  reveal: ['Reveal enemies', 'Ines', 'SilverAsh', 'Elysium'],
};
type Role = keyof typeof roles;
const plans: Record<string, { tip: string; roles: Role[] }> = {
  ro6_ending_1: { tip: 'Share Cadejo’s roar with a sturdy blocker and nearby allies. Save area damage for the hounds.',
    roles: ['block', 'waves', 'group', 'dp', 'arts', 'air'] },
  ro6_ending_2: { tip: 'Slow Lorenz, then heal the Modules. Keep a second healer ready for faster blasts.',
    roles: ['slow', 'sustain', 'group', 'ground', 'dp', 'arts'] },
  ro6_ending_3: { tip: 'Deploy before the lock. Protect the highest-HP ally and save anti-air for the third form.',
    roles: ['dp', 'air', 'sustain', 'group', 'reveal', 'slow'] },
};
const general: typeof plans[string] = { tip: 'Cover the basics first. Select an ending for a boss-specific team.',
  roles: ['block', 'sustain', 'dp', 'air', 'arts', 'slow'] };

export function teamPlan(operators: Op[], recruited: string[], ending?: string, run?: GuideContext) {
  const plan = (ending && plans[ending]) || general;
  const team = operators.filter(op => recruited.includes(op.id));
  const assigned = new Set<string>();
  function covers(key: Role, op: Op) {
    if (roles[key].includes(op.name)) return true;
    switch (key) {
      case 'dp': return op.tags?.includes('DP-Recovery');
      case 'block': return op.profession === 'Defender' || op.branch === 'Centurion';
      case 'waves': return ['Centurion', 'Artilleryman', 'Splash Caster', 'Flinger', 'Ambusher'].includes(op.branch ?? '');
      case 'arts': return op.profession === 'Caster' || op.branch === 'Arts Fighter';
      case 'sustain': return op.profession === 'Medic' && op.branch !== 'Incantation Medic' || op.branch === 'Guardian';
      case 'group': return op.branch === 'Multi-target Medic';
      case 'ground': return op.profession === 'Guard' && op.tags?.includes('DPS');
      case 'air': return op.branch === 'Marksman';
      case 'slow': return op.branch === 'Decel Binder' || op.tags?.includes('Slow') || op.controlSkills?.length;
      case 'reveal': return false;
    }
  }
  const slots = plan.roles.map(key => {
    const [role, ...names] = roles[key];
    const pool = names.flatMap(name => operators.find(op => op.name === name) ?? []);
    if (run) pool.sort(guideOrder(run));
    // Allow role overlap (e.g. Ines covers DP and reveal), but don't
    // count the primary healer again as the requested second Medic.
    const fits = team.filter(op => covers(key, op) && (key !== 'group' || !assigned.has(op.id)));
    const flexibility = (op: Op) => plan.roles.filter(r => covers(r, op)).length;
    const member = fits.sort((a, b) => flexibility(a) - flexibility(b))[0];
    if (member) assigned.add(member.id);
    return { role, member, options: pool.filter(op => !recruited.includes(op.id)) };
  });
  return { tip: plan.tip, slots };
}

const puppet = (id: string) => /^rogue_6_relic_legacy_11[45]$/.test(id);
const artsBoost = (item: Offer) => /^All enemies take \+\d+% Arts damage/i.test(item.description ?? '');
function pair(a: Offer, b: Offer) {
  if (a.id === 'rogue_6_scrap_G_09' && b.id === 'rogue_6_scrap_G_07')
    return 'Entangled Wood must be held before picking up Multiplying Moss to benefit from the three Mossballs.';
  if (a.id === 'rogue_6_scrap_G_04' && b.id === 'rogue_6_scrap_G_06')
    return 'A perfect battle followed by a recruit grows both Parts. A flawed battle breaks the tree.';
  if (puppet(a.id)) {
    if (/rogue_6_relic_(fight_17|legacy_116|legacy_51)$/.test(b.id)) return 'The Stun can trigger the Puppet’s Arts damage.';
    if (/^rogue_6_relic_legacy_5[45]$/.test(b.id)) return 'Longer disabling effects can extend the Puppet’s damage window.';
    if (artsBoost(b)) return 'More Arts damage while enemies are stunned, frozen or bound.';
  }
  if (/^rogue_6_relic_(legacy_77|artifact_6)$/.test(a.id) && /^rogue_6_relic_(fight_17|legacy_10[56])$/.test(b.id))
    return 'Faster redeployment can trigger the deployment effect more often. Check class restrictions.';
  if (a.id === 'rogue_6_relic_cargo_2' && b.id === 'rogue_6_relic_cargo_4')
    return 'Collect the marked Native to gain another Part for Sorrowful Red.';
  if (a.id === 'rogue_6_relic_fight_17' && /^All enemies take \+\d+% Physical damage/i.test(b.description ?? ''))
    return 'The Physical damage bonus also helps the landing blast.';
}

export function combinations(item: Offer, owned: Offer[]) {
  return owned.flatMap(other => {
    if (item.id === other.id) return [];
    const reason = pair(item, other) ?? pair(other, item);
    return reason ? [{ other, reason }] : [];
  });
}

export function beneficiaries(item: Offer, team: Op[]) {
  const effect = item.description ?? '';
  if (puppet(item.id)) return team.filter(op => op.controlSkills?.length);
  if (/^rogue_6_relic_fight_[12]$/.test(item.id)) {
    const side = item.id.endsWith('_1') ? 'Ranged' : 'Melee';
    return team.filter(op => op.position === side && (op.tags?.includes('DPS') ||
      ['Caster', 'Sniper', 'Guard'].includes(op.profession) || op.branch === 'Agent' || op.branch === 'Incantation Medic'));
  }
  const damage = effect.match(/^All enemies take \+\d+% (Arts|Physical) damage/i);
  if (damage) return team.filter(op => {
    const arts = op.profession === 'Caster' || ['Incantation Medic', 'Arts Fighter', 'Hexer', 'Decel Binder'].includes(op.branch ?? '');
    return damage[1] === 'Arts' ? arts : !arts && (['Guard', 'Sniper'].includes(op.profession) ||
      ['Agent', 'Merchant'].includes(op.branch ?? ''));
  });
  if (item.id === 'rogue_6_relic_assign_6') return team.filter(op => op.profession === 'Medic');
  if (/all operators|all allied units/i.test(effect)) return team;
  return team.filter(op => (op.branch && effect.includes(op.branch + ' Operator')) || effect.split(/[^a-z]+/i).some(word => word === op.profession || word === op.profession + 's'));
}
