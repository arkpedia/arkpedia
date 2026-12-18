import type { Rule } from './damageRules';

// These archived slots have a fixed primary action. The build projects fields
// from skill_table for each rank instead of reading translated percentages.
// Keep one-off events separate from attack intervals, including empowered next
// attacks. An active skill's regular rate excludes the charge / SP cycle.
const buff = { atk: 'atk' };
const speed = { attack_speed: 'attack_speed' };
const scale = { atk_scale: 'atk_scale' };
const quick = { ...buff, ...speed };
const limit = 'attack@max_target';
const strike = 'attack@atk_scale';

function regular(type: Rule['type'], rank: Rule['rank'], targets: Rule['targets'] = 1): Rule {
  return { kind: 'attack', rank, type, targets, complete: true };
}
function once(type: Rule['type'], targets: Rule['targets'] = 1, hits = 1): Rule {
  return { kind: 'cast', rank: { ...scale, hits }, type, targets, complete: true };
}
function next(type: Rule['type'], hits = 1, targets: Rule['targets'] = 1): Rule {
  return { ...once(type, targets, hits), kind: 'next' };
}

const phys = 'Physical', arts = 'Arts';
const block = 'block', area = 'area';
export const directRanks: Record<string, Rule> = {
  'adnach:1': regular(phys, buff),
  'aglina:1': regular(arts, buff),
  'aglina:3': regular(arts, buff, limit),
  'amgoat:2': { ...next(arts, 2, area), rank: { ...scale, hits: 2, res_factor: 'magic_resistance',
    secondary_scale: 'atk_scale', ordinary_secondary: 1 } },
  'amgoat:3': regular(arts, { ...buff, base_attack_time: 'base_attack_time' }, limit),
  'aprl:1': next(phys),
  'aprl:2': regular(phys, buff),
  'archet:3': regular(phys, { ...buff, hits: 'attack@times' }, limit),
  'ash:1': { ...regular(phys, { ...buff, hits: 'attack@times' }), permanent: true },
  'bibeak:2': once(arts, 'max_target'),
  'bpipe:1': regular(phys, quick),
  'bpipe:2': next(phys, 2),
  'bpipe:3': regular(phys, { ...buff, hits: 3, base_attack_time: 'base_attack_time', block: 'block_cnt' }),
  'ctable:1': regular(phys, buff),
  'durnar:1': regular(arts, buff),
  'durnar:2': regular(arts, buff, block),
  'estell:1': regular(phys, buff, block),
  'estell:2': regular(phys, buff, block),
  'falco:1': regular(phys, quick),
  'fang2:2': regular(phys, { ...buff, block: 'block_cnt' }, block),
  'franka:1': regular(phys, quick),
  'franka:2': regular(phys, { ...buff, talent_scale: 'talent_scale' }),
  'frncat:2': regular(arts, buff),
  'ghost:1': regular(phys, buff, block),
  'ghost:2': regular(phys, buff, block),
  'glassb:2': regular(arts, buff, limit),
  'gnosis:1': next(arts, 2),
  'gnosis:2': once(arts, area),
  'gnosis:3': { kind: 'attack', type: arts, targets: 'max_target', rank: { ...speed, frozen_finisher: 'atk_scale' } },
  'grani:2': regular(phys, { ...buff, block: 'block_cnt' }, block),
  'greyy:1': regular(arts, speed, area),
  'greyy:2': regular(arts, speed, area),
  'gyuki:2': regular(phys, buff),
  'hsguma:1': regular(phys, buff),
  'hsguma:2': { kind: 'trigger', type: phys, rank: scale, targets: 1, complete: true },
  'hsguma:3': regular(phys, buff, area),
  'ifrit:2': { ...next(arts, 1, area), rank: { ...scale, followup_scale: 'burn.atk_scale', followup_hits: 3 },
    note: 'note.talent.immolation' },
  'jesica:1': next(phys),
  'jesica:2': regular(phys, buff),
  'kroos2:1': regular(phys, { ...buff, hits: 2 }),
  'lava:1': regular(arts, speed, area),
  'mint:1': regular(arts, { atk_scale: strike }, area),
  'mlynar:1': { kind: 'attack', type: phys, rank: { atk: 2, atk_scale: strike } },
  'mlynar:2': { kind: 'attack', type: phys, rank: { atk: 2, atk_scale: strike, hits: 2, base_attack_time: 'base_attack_time' } },
  'mlynar:3': { kind: 'attack', type: phys, targets: limit, followupType: 'True',
    rank: { trait_bonus: 'trait_up', atk_scale: strike, followup_hits: 1, followup_scale: 'atk_scale' } },
  'mostma:1': regular(arts, buff, area),
  'mostma:2': { kind: 'tick', type: arts, rank: { ...scale, period: 1 }, targets: area, complete: true },
  'orchid:1': regular(arts, quick),
  'popka:1': regular(phys, buff, block),
  'quartz:1': regular(phys, buff, block),
  'sddrag:1': regular(phys, quick),
  'skgoat:1': regular(arts, buff),
  'skybx:1': next(phys, 1, area),
  'stward:1': next(arts),
  'surtr:1': next(arts),
  'surtr:2': regular(arts, { ...buff, single_target_scale: 'attack@surtr_s_2[critical].atk_scale' }, limit),
  'svrash:1': { ...next(phys), melee: true },
  'svrash:3': { ...regular(phys, buff, limit), melee: true },
  'swllow:1': next(phys, 2),
  'swllow:2': regular(phys, { ...buff, hits: 3 }),
  'texas:2': once(arts, area, 2),
  'vigna:1': regular(phys, buff),
  'waaifu:2': once(phys, area),
  'wildmn:1': regular(phys, speed),
  'wildmn:2': regular(phys, buff),
  'wyvern:1': regular(phys, buff),
};
