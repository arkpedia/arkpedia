// node --import tsx scripts/build/build-dps-timing.ts <pinned tables directory with en/, cn/> <SD manifest.json>
// The table revision is data/upstream.lock.json ArknightsAssets/ArknightsGamedata.
// SD source: arkpedia-sd-assets c90415ec7983c5a0122a300f86cf6c9c7a84704f, default front only.
// Keep animation cues separate from game-specified duration, cost and ammunition.
import { readFileSync, writeFileSync } from 'node:fs';

const [root, manifest] = process.argv.slice(2);
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const { models } = read(manifest);
const regional = ['en', 'cn'].map(region => {
  const table = (name: string) => read(root + '/' + region + '/' + name + '_table.json');
  const records = { ...table('character'), ...table('char_patch').patchChars };
  return { records, skills: table('skill'), ids: Object.fromEntries(Object.keys(records)
    .filter(id => id.startsWith('char_')).map(id => [id.split('_').at(-1), id])) };
});
type Level = {
  duration: number;
  spData: { maxChargeTime: number; spType: string };
  skillType: string;
  blackboard: { key: string; value: number }[];
};
const fields: Record<string, Record<string, string>> = {
  'wisdel:2': { overloadScale: 'attack@atk_scale_ol' },
  'lemuen:2': { aim: 'attack@aim_duration', aimStep: 'attack@interval', aimed: 'attack@fin_atk_scale' },
  'vvana:2': { gain: 'attack@steal_atk_speed', proc: 'attack@prob_twice' },
  'spuria:2': { stun: 'stun_time', chance: 'prob' },
  'excu2:3': { increment: 'attack@atk', cap: 'attack@max_stack_cnt' },
  'pepe:3': { increment: 'attack@atk', cap: 'attack@max_stack_cnt' },
  'kichi:1': { increment: 'atk', cap: 'max_stack_cnt' },
  'ines:2': { gain: 'attack@steal_atk_speed', speedCap: 'attack@steal_atk_speed_max' },
  'veen:2': { gain: 'attack@veen_s_2_buff[stack].attack_speed', increment: 'attack@veen_s_2_buff[stack].atk',
    cap: 'attack@veen_s_2_buff[stack].max_stack_cnt' },
  'puzzle:2': { dot: 'attack@atk_scale_2', cap: 'attack@max_cnt', lifetime: 'attack@duration_2' },
  'vulpis:3': { initialSpeed: 'attack_speed' },
  'kroos2:2': { double: 'attack@max_stack_count' },
  'surfer:2': { steal: 'def_steal', limit: 'def_steal_max' },
  'thorn2:3': { increment: 'atk_scale_per_interval', cap: 'max_stack_cnt', resistance: 'magic_resistance',
    resistanceStep: 'magic_resistance_per_interval' },
  'thorns:3': { laterAtk: 'thorns_s_3[b].atk', laterSpeed: 'thorns_s_3[b].attack_speed' },
  'headb2:2': { laterAtk: 'headb2_s_2[second].atk' }, 'dminon:2': { laterSpeed: 'attack_speed' },
  'takila:2': { charged: 'enhance_duration', chargedTargets: 'attack@plus_max_target', chargedScale: 'attack@plus_atk_scale' },
  'pepe:2': { extraSpeed: 'attack_speed_extra' },
  'pinecn:2': { atk1: 'pinecn_s_2[b].atk', atk2: 'pinecn_s_2[c].atk', atk3: 'pinecn_s_2[d].atk' },
  'marcil:1': { start: 'chant_duration' }, 'marcil:3': { start: 'chant_duration' },
  'aglna2:2': { start: 'chant_duration' },
  'aphris:3': { start: 'charge_time' }, 'grabds:2': { start: 'sleep' }, 'mudrok:3': { start: 'sleep' },
  'sunbr:2': { start: 'disarm' }, 'marcil:2': { start: 'chant_duration' },
  'angel2:2': { extra: 'addtional_ammo_each' }, 'chen2:2': { charged: 'attack@another_trigger_time' },
  'blkngt:2': { window: 'blkngt_s_2.duration' }, 'utage:2': { window: 'duration' },
  'glady:3': { window: 'hit_duration' }, 'firwhl:2': { window: 'projectile_life_time' },
  'ethan:1': { window: 'attack@duration' }, 'wang:1': { window: 'attack@sluggish' },
  'crosly:3': { start: 'attack@s3_cd' },
};
for (const key of ['greyy2:2', 'hbound:1', 'hbound:2', 'thorn2:1', 'thorn2:2', 'thorn2:3', 'tinman:1',
  'tinman:2', 'tachak:1', 'podego:2', 'pasngr:3']) {
  fields[key] = { ...fields[key], window: 'projectile_delay_time' };
}
const output: string[] = [];
for (const op of read('public/dps-roster.json').operators) {
  const source = regional.find(({ ids }) => ids[op.id]);
  if (!source) throw Error(op.id);
  const id = source.ids[op.id];
  const model = models['operator/' + id + '/default/front'];
  for (const { slot, ranks } of op.skills) {
    const key = op.id + ':' + slot;
    const skillId = source.records[id].skills[slot - 1].skillId;
    const levels: Level[] = source.skills[skillId].levels;
    if (levels.length !== ranks.length) throw Error(key + ' rank count');
    const record: Record<string, number | number[]> = {};
    function add(name: string, values: number[]) {
      if (!values.every(Number.isFinite)) throw Error(key + ' invalid ' + name);
      record[name] = values.every(v => v === values[0]) ? values[0] : values;
    }
    const projection = { ...fields[key] };
    const ammo = levels[0].blackboard.find(b => ['attack@trigger_time', 'attack@s3_trigger_time', 'attack@s2.trigger_time'].includes(b.key));
    if (ammo) projection.ammo = ammo.key;
    // Literal counts in the game text, absent from the skill blackboard.
    if (key === 'aurora:2' || key === 'ash:2') record.ammo = key === 'ash:2' ? 31 : 9;
    for (const [name, field] of Object.entries(projection))
      add(name, levels.map(level => level.blackboard.find(b => b.key === field)?.value ?? NaN));
    if (levels.some(level => level.spData.maxChargeTime > 1))
      add('charges', levels.map(level => level.spData.maxChargeTime));
    if (levels[0].skillType === 'AUTO' && levels[0].spData.spType === 'INCREASE_WITH_TIME') record.auto = 1;
    if (levels.some((level, index) => level.duration > 0 && ranks[index].duration !== level.duration))
      add('duration', levels.map(level => level.duration));
    const roles = model?.animationRoles;
    const animation = roles?.skills?.[slot - 1] ?? roles?.attack;
    const clip = animation?.loop;
    const hit = model?.hits?.[clip]?.[0];
    const length = model?.animations?.[clip];
    if (hit >= 0 && length > 0 && hit <= length) {
      record.release = Math.round(hit * 30);
      record.length = Math.round(length * 30);
    }
    output.push('  ' + JSON.stringify(key) + ': ' + JSON.stringify(record));
  }
}
writeFileSync('config/dps-timing.json', '{\n' + output.sort().join(',\n') + '\n}\n');
