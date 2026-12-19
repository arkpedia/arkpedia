// node --import tsx scripts/build/build-dps-healing-extras.ts <pinned en/ and cn/ table directory>
// ArknightsAssets/ArknightsGamedata revision in data/upstream.lock.json. Project
// numbers only: no assumptions from prose or inference from rendered strings.
import { readFileSync, writeFileSync } from 'node:fs';
const root = process.argv[2];
type Row = { blackboard: { key: string; value: number }[] };
type Candidate = Row & {
  requiredPotentialRank: number;
  unlockCondition: { phase: string; level: number };
};
type Operator = { skills: { skillId: string }[]; talents: { candidates: Candidate[] }[]; trait: { candidates: Candidate[] } };
const operators = new Map<string, { op: Operator; skills: Record<string, { levels: Row[] }> }>();
for (const region of ['en', 'cn']) {
  const read = (name: string) => JSON.parse(readFileSync(root + '/' + region + '/' + name + '_table.json', 'utf8'));
  const skills = read('skill');
  const characters: Record<string, Operator> = { ...read('character'), ...read('char_patch').patchChars };
  for (const [name, op] of Object.entries(characters)) {
    const id = name.split('_').at(-1)!;
    if (name === 'token_10041_cathy_catsld' && !operators.has('cathyDevice')) operators.set('cathyDevice', { op, skills });
    if (name.startsWith('char_') && !operators.has(id)) operators.set(id, { op, skills });
  }
}
const skills: Record<string, string> = {
  'mortis:2': 'value', 'angel2:2': 'shield_max_hp_ratio shield_max_duration', 'judge:2': 'shield_scale', 'judge:3': 'hp_ratio',
  'morgan:1': 'attack@hp_ratio', 'morgan:2': 'morgan_s_2.hp_ratio hp_ratio shield_duration',
  'radian:1': 'hp_ratio', 'zuole:2': 'hp_ratio scale max_scale', 'zuole:3': 'times shield_scale max_scale shield_duration',
  'ifrit:3': 'hp_ratio', 'aprot2:2': 'hp_ratio', 'bena:2': 'hp_ratio', 'vrdant:2': 'hp_ratio',
  'mizuki:3': 'attack@hp_ratio', 'huang:3': 'hp_ratio', 'utage:2': 'hp_ratio', 'akafyu:2': 'hp_ratio',
  'yu:3': 'max_hp', 'shu:3': 'e_atk e_attack_speed',
  'surtr:3': 'duration hp_ratio max_hp', 'baslin:2': 'attack@scale', 'cgbird:2': 'atk_scale duration', 'shining:2': 'atk_scale duration',
  'tuye:1': 'atk_scale duration', 'tuye:2': 'heal_scale max_hp_ratio',
  'papyrs:1': 'shield_scale_skill', 'bldsk:2': 'hp_ratio duration', 'flwr2:2': 'attack@hp_ratio attack@buff_duration',
  'reckpr:2': 'attack@buff_duration attack@fixed_heal_value', 'kalts:3': 'attack@hp_ratio',
  'hodrer:3': 'attack@value', 'monstr:3': 'damage_per_second', 'turdus:2': 'turdus_s2[self_damage].hp_ratio',
  'varkis:2': 'max_hp_ratio dynamic_dec_per_sec', 'whispr:1': 'status_resistance[limit]',
  'whispr:2': 'attack@status_resistance[limit]', 'peper:2': 'talent@hp_ratio', 'vendla:2': 'atk_scale',
  'cetsyr:3': 'attack@cetsyr_s_3[cal_hp_ratio].interval', 'mberry:2': 'ep_damage_resistance',
};
const regeneration = 'hp_recovery_per_sec_by_max_hp_ratio';
const talents: Record<string, string[]> = {
  mortis: ['damage_resistance dark_damage_mul_factor'], aglna2: ['', regeneration], angel2: ['hp_ratio'], sbell2: ['', 'hp_ratio'], svash2: ['', regeneration + ' interval'],
  texas2: ['hp_ratio'], thorns: ['', 'delay ' + regeneration], vulpis: ['', 'interval vulpis_t_2[heal][interval].' + regeneration],
  yu: ['', 'cnt ep_heal_ratio ' + regeneration], tocka: ['heal_scale'], judge: ['max_hp_ratio kill_hp_ratio born_hp_ratio'],
  rmixer: ['', 'interval shield'], cathyDevice: ['max_shield_ratio interval shield_ratio_each_trigger'],
  flameb: ['max_hp max_stack_cnt'], breeze: ['max_hp'], shu: ['', 'max_hp attack_speed atk'],
  cgbird: ['magic_resistance'], reckpr: ['attack_speed duration'], ccheal: ['atk duration'], dolris: ['attack@heal_cd attack@heal_scale'],
  hsgma2: ['hsgma2_t_1[heal].interval hsgma2_t_1[heal].' + regeneration],
  rdoc: ['max_hp', 'dec_rate'], swire2: ['', 'cost hp_ratio cost_multi'],
  aglina: ['', 'hp_recovery_per_sec'], aurora: [regeneration], beewax: [regeneration], billro: ['heal_scale billro_t_1[enhance].heal_scale'],
  branch: ['hp_ratio'], cetsyr: ['attack@trait_mul talent_duration'], chen3: ['', 'stack_time heal_atk_scale_min heal_atk_scale_max'],
  chnut: ['ep_heal_scale'], etlchi: ['', 'hp_ratio etlchi_t_2[heal].hp_ratio'], glady: [regeneration],
  gvial2: ['', 'heal_scale_1 heal_scale_2 hp_ratio'], haak: ['hp_ratio', 'heal_scale'], helage: ['', 'hp_recovery_per_sec'],
  highmo: ['value'], hpsts: [regeneration], huang: ['hp_ratio huang_t_1[heal].hp_ratio'],
  humus: ['max_hp_ratio'], kalts2: ['', 'hp_recovery_per_sec buff_duration rhodes_bonus'],
  kirara: ['kirara_t_2.hp_recovery_per_sec_by_max_hp_ratio'], lumen: ['', 'heal_scale duration'], luton: ['hp_ratio'],
  mberry: ['atk'], mudrok: ['hp_ratio interval'], myrtle: ['hp_recovery_per_sec'], nowell: ['heal_scale_up'],
  pallas: ['', 'value'], papyrs: ['attack@scale attack@shield_duration'], peper: ['hp_ratio value'],
  reed2: ['', 'scale'], rosesa: ['heal_scale'], saga: ['', 'hp_ratio duration ' + regeneration],
  sensi: ['heal_scale'], slent2: ['', 'hp_ratio atk_to_hp_recovery_ratio'], turdus: ['attack@chain.atk_scale_2'],
  tuye: ['delay heal_scale_2'], ulpia: ['value1 value2 hp_ratio'], vendla: ['heal_scale'], vrdant: [regeneration],
  whispr: ['atk_to_hp_recovery_ratio'], yukari: ['max_target heal_scale'],
};
const value = (row: Row, field: string) => row.blackboard.find(b => b.key === field)?.value;
const skillRows = Object.entries(skills).map(([key, fields]) => {
  const [id, slot] = key.split(':');
  const { op, skills: table } = operators.get(id)!;
  const { levels } = table[op.skills[Number(slot) - 1].skillId];
  const params = Object.fromEntries(fields.split(' ').map(field => {
    const values = levels.map(level => value(level, field));
    if (!values.every(Number.isFinite)) throw Error(key + ' missing field ' + field);
    return [field, values.every(v => v === values[0]) ? values[0] : values];
  }));
  return '    ' + JSON.stringify(key) + ': ' + JSON.stringify(params);
});
const talentRows = Object.entries(talents).map(([id, names]) => {
  const { op } = operators.get(id)!;
  const projected = names.map((fields, i) => {
    if (!fields) return [];
    const candidates = op.talents[i].candidates;
    for (const field of fields.split(' '))
      if (!candidates.some(c => Number.isFinite(value(c, field)))) throw Error(id + ' missing field ' + field);
    return candidates.map(c => ({
      elite: Number(c.unlockCondition.phase.slice(-1)), level: c.unlockCondition.level, potential: c.requiredPotentialRank + 1,
      values: Object.fromEntries(fields.split(' ').map(field => [field, value(c, field)])),
    }));
  });
  return '    ' + JSON.stringify(id) + ': ' + JSON.stringify(projected);
});
const drain = value(operators.get('haak')!.op.trait.candidates[0], 'hp_ratio');
if (!drain || ['angel2', 'spuria'].some(id => value(operators.get(id)!.op.trait.candidates[0], 'hp_ratio') !== drain))
  throw Error('Geek trait HP drain mismatch');
writeFileSync('config/dps-healing-extras.json', '{\n  "haakDrain": ' + drain +
  ',\n  "skills": {\n' + skillRows.sort().join(',\n') + '\n  },\n  "talents": {\n' + talentRows.sort().join(',\n') + '\n  }\n}\n');
