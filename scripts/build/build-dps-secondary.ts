// Project only operands used by the event model. Optional argument is the same
// offline pinned table folder used by build-dps-modules.ts.
import { readFileSync, writeFileSync } from 'node:fs';
const repo = 'ArknightsAssets/ArknightsGamedata';
const revision = JSON.parse(readFileSync('data/upstream.lock.json', 'utf8')).repositories[repo].commit;
type Row = { blackboard: { key: string; value: number }[] };
type Candidate = Row & { unlockCondition: { phase: string; level: number }; requiredPotentialRank: number };
type Character = { skills: { skillId: string }[]; talents: { candidates: Candidate[] }[] };
async function table<T>(region: string, name: string): Promise<T> {
  const file = name + '_table.json';
  if (process.argv[2]) return JSON.parse(readFileSync([process.argv[2], region, file].join('/'), 'utf8'));
  const response = await fetch('https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + region + '/gamedata/excel/' + file);
  if (!response.ok) throw Error('Missing ' + file);
  return response.json();
}
const skillInputs: Record<string, string> = {
  'lessng:3': 'magical_value',
  'pianst:2': 'atk max_stack_cnt interval',
  'billro:3': 'attack@damage_scale',
  'brigid:1': 'times',
  'melnte:2': 'scale',
  'orchd2:1': 'atk_scale_2',
  'marcil:3': 'skill_cost_min_sp mana_max sp_cost_extra extra_chant_duration',
  'judge:1': 'judge_s_1_enhance_checker.atk_scale',
  'kafka:2': 'duration',
  'blitz:2': 'attack_speed talent_scale',
  'chen3:2': 'chen3_s2[respawn_buff].atk',
  'tachak:1': 'def_penetrate_fixed',
  'provs:2': 'base_attack_time',
  'rockr:2': 'atk scale',
  'tmslot:2': 'atk attack_speed',
  'vendla:2': 'atk_scale',
  'aosta:2': 'talent_scale',
  'aphris:3': 'attack@extra_atk_scale',
  'aroma:1': 'atk_scale_to_fly',
  'aroma:2': 'attack@atk_scale_when_fly_finish',
  'bgsnow:3': 'bgsnow_s_3[atk_up].atk_scale',
  'chen3:3': 'projectile_min_atk_scale hp_ratio',
  'chyue:2': 'atk_scale_down',
  'closur:3': 'attack_trigger_cnt max_trigger_cnt',
  'clemnt:1': 'ep_damage_ratio',
  'dminon:3': 'attack@aoe_atk_scale attack@cd',
  'dusk:2': 'damage_scale',
  'ebnhlz:3': 'talent_scale_multiplier',
  'excu2:3': 'attack@final_atk_scale attack@atk attack@trigger_time attack@max_stack_cnt',
  'halo2:2': 'atk_scale_link',
  'halo2:3': 'attack@atk_share',
  'hbound:2': 'heavy_atk_scale value',
  'hdbell:2': 'attack@max_atk_scale',
  'headb2:3': 'splash_atk_scale_bonus',
  'heyak:3': 'attack@max_atk_scale',
  'ju:2': 'atk_scale_s2_extra',
  'lemuen:2': 'attack@fin_atk_scale attack@aim_duration',
  'lmlee:2': 'factor_atk_scale max_stack_cnt paper_duration',
  'mlynar:3': 'atk_scale per_kill_reduce',
  'morphs:1': 'extra_atk_scale max_stack_cnt',
  'oblvns:2': 'attack@attack_speed attack@atk',
  'oxi:2': 'atk stack_duration attack@buffed_attack_atk_scale',
  'tocka:3': 'bonus_init_atk bonus_duration bonus_atk_dec_per_sec',
  'morphs:2': 'attack@wake_atk_scale',
  'morphs:3': 'attack@splash_atk_scale',
  'narant:3': 'atk_scale_aoe attack@aoe.max_target',
  'nearl2:3': 'value',
  'pedro:1': 'debuff_atk_scale',
  'phenxi:2': 'atk_scale_2',
  'snhunt:2': 'atk_scale_2',
  'siege2:2': 'sp_recovery_per_sec buff_stack_cnt',
  'swire2:3': 'atk_scale',
  'thorn2:3': 'magic_resistance max_magic_resistance max_atk_scale max_stack_cnt',
  'veen:2': 'attack@veen_s_2_buff[stack].atk attack@veen_s_2_buff[stack].attack_speed attack@veen_s_2_buff[stack].max_stack_cnt',
  'veen:3': 'attack@bounce_atk_scale merge_hit_cnt',
  'weedy:3': 'value duration',
  'yu:3': 'ep_damage_ratio',
};
const talentInputs: Record<string, string[]> = {
  almond: ['sp'],
  amgoat: ['', 'sp_min sp_max'],
  clour: ['sp_recovery_per_sec'],
  ifrit: ['', 'sp interval'],
  lava2: ['lava2_t_1[self].sp'],
  lisa: ['sp_recovery_per_sec'],
  mostma: ['sp_recovery_per_sec'],
  serum: ['delay sp_recovery_per_sec'],
  zumama: ['', 'sp_recovery_per_sec'],
  aglna2: ['atk_scale_hi atk_scale_lo', 'atk'],
  amoris: ['damage_scale weak[limit] prob', 'atk'],
  angel2: ['aoe_atk_scale prob'],
  aosta: ['atk_scale duration'],
  aphris: ['atk'],
  ascln: ['atk_ratio debuff_duration max_stack_cnt'],
  bluep: ['poison_damage'],
  lessng: ['', 'atk add_atk_duration'],
  kazema: ['damage_scale'],
  iris: ['atk_scale'],
  puzzle: ['atk_scale'],
  cerber: ['atk_scale', 'atk attack_speed'],
  chyue: ['damage_scale'],
  ctrail: ['atk_scale'],
  savage: ['atk'],
  clemnt: ['t1_atk_scale prob_normal prob_special'],
  crosly: ['', 'damage_scale'],
  dminon: ['atk_scale', 'atk_scale'],
  dolris: ['', 'atk_scale'],
  ebnhlz: ['atk_scale', 'atk_scale'],
  etlchi: ['magic_value dot_duration'],
  gdglow: ['attack@atk_scale_2'],
  ghost2: ['atk_scale'],
  halo2: ['attack_speed max_stack_cnt', 'halo2_t_1[weak].damage_scale halo2_t_1[weak].interval halo2_t_1[weak].damage_scale_max'],
  hbisc2: ['damage_scale weak[magic][limit]'],
  headb2: ['attack@splash_atk_scale'],
  judge: ['', 'atk_scale'],
  lin: ['atk_scale'],
  logos: ['atk_scale prob', 'magic_resistance atk_addition'],
  makoto: ['', 'atk_scale'],
  mlynar: ['atk_scale_base atk_scale_up', 'atk_scale'],
  morphs: ['', 'damage_scale damage_duration interval'],
  nearl2: ['atk_scale'],
  nights: ['magic_resistance duration'],
  oblvns: ['def_penetrate_ratio magic_resist_penetrate_ratio max_cnt', 'attack_speed'],
  oxi: ['ep_damage_ratio', 'field_atk_scale field_duration field_interval'],
  pasngr: ['pasngr_t_1[enhance].damage_scale pasngr_t_1[enhance].duration', 'atk'],
  iana: ['damage_scale weak[limit]'],
  pianst: ['atk_scale'],
  platnm: ['attack@min_delta attack@max_delta attack@min_atk_scale attack@max_atk_scale'],
  roland: ['atk_scale'],
  sbell2: ['talent_magic_scale'],
  snhunt: ['atk_scale'],
  thorn2: ['atk', 'attack_speed_ally'],
  thorns: ['damage[normal] damage[ranged] duration'],
  thumpy: ['ep_damage_ratio[trigger]'],
  tocka: ['', 'attack@t2_magic_atk_scale attack@t2_buff_duration'],
  typhon: ['def_penetrate max_stack_cnt', 'atk_scale'],
  veen: ['atk attack_speed', 'attack@value attack@duration attack@max_stack_cnt'],
  vulpis: ['atk_scale interval'],
  wintim: ['attack_speed'],
  yu: ['yu_t_1[enemy].atk_scale yu_t_1[enemy].ep_damage_ratio'],
};
function field(row: Row, key: string) {
  return row.blackboard.find(item => item.key === key)?.value;
}
async function region(language: string) {
  const [characters, patches, skills] = await Promise.all([
    table<Record<string, Character>>(language, 'character'),
    table<{ patchChars: Record<string, Character> }>(language, 'char_patch'),
    table<Record<string, { levels: Row[] }>>(language, 'skill'),
  ]);
  return { operators: { ...characters, ...patches.patchChars }, skills };
}
async function main() {
  const [en, cn] = await Promise.all([region('en'), region('cn')]);
  const operators = Object.entries({ ...cn.operators, ...en.operators });
  function op(id: string) {
    const matches = operators.filter(([key]) => key.startsWith('char_') && key.endsWith('_' + id));
    if (matches.length !== 1) throw Error('Ambiguous operator ' + id);
    return matches[0][1];
  }
  const skills = Object.entries(skillInputs).map(([key, names]) => {
    const [id, slot] = key.split(':');
    const skillId = op(id).skills[Number(slot) - 1].skillId;
    const levels = (en.skills[skillId] ?? cn.skills[skillId]).levels;
    const projection = Object.fromEntries(names.split(' ').map(name => {
      const values = levels.map(row => field(row, name));
      if (!values.length || !values.every(Number.isFinite)) throw Error('Missing ' + key + ' ' + name);
      return [name, new Set(values).size === 1 ? values[0] : values];
    }));
    return '    ' + JSON.stringify(key) + ': ' + JSON.stringify(projection);
  });
  const talents = Object.entries(talentInputs).map(([id, names]) => {
    const projection = names.map((list, index) => {
      if (!list) return [];
      const candidates = op(id).talents[index].candidates;
      const keys = list.split(' ');
      for (const name of keys) {
        if (!candidates.some(row => Number.isFinite(field(row, name)))) throw Error('Missing ' + id + ' ' + name);
      }
      return candidates.map(row => ({
        elite: Number(row.unlockCondition.phase.slice(-1)), level: row.unlockCondition.level,
        potential: row.requiredPotentialRank + 1, values: Object.fromEntries(keys.map(name => [name, field(row, name)])),
      }));
    });
    return '    ' + JSON.stringify(id) + ': ' + JSON.stringify(projection);
  });
  writeFileSync('config/dps-secondary.json', '{\n  "skills": {\n' + skills.sort().join(',\n') +
    '\n  },\n  "talents": {\n' + talents.sort().join(',\n') + '\n  }\n}\n');
}
void main();
