// Run from a hydrated app root. Optional argument: pinned offline EN/CN tables directory.
import { readFileSync, writeFileSync } from 'node:fs';

type Board = { key: string; value: number }[];
type Candidate = { blackboard: Board; requiredPotentialRank: number; unlockCondition: { phase: string; level: number } };
type Character = { talents: { candidates: Candidate[] }[]; skills: { skillId: string }[] };
type Skill = { levels: { blackboard: Board }[] };
const repo = 'ArknightsAssets/ArknightsGamedata';
const revision = JSON.parse(readFileSync('data/upstream.lock.json', 'utf8')).repositories[repo].commit;
async function table<T>(region: string, name: string): Promise<Record<string, T>> {
  const file = region + '/' + name + '.json';
  if (process.argv[2]) return JSON.parse(readFileSync(process.argv[2] + '/' + file, 'utf8'));
  const response = await fetch('https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + region + '/gamedata/excel/' + name + '.json');
  if (!response.ok) throw Error('Missing ' + file);
  return response.json();
}
const ids = 'aroma blemsh ceylon dagda phenxi flamtl laios lmlee mizuki renatu haini inside halo halo2 svash2 swire2 spikes demetr blitz chiave coldst fmout glacus hadiya hamoni whitw2 melnte morgan odda liesel rmixer orchd2 cqbw tmoris toddi strong bibeak crow kichi rockr varkis jaksel fartth sidero ines milu heyak ray excu2 lemuen'.split(' ');
const fields = (items: Board) => Object.fromEntries(items.map(({ key, value }) => [key, value]));
async function main() {
  const [en, cn, skills] = await Promise.all([table<Character>('en', 'character_table'),
    table<Character>('cn', 'character_table'), table<Skill>('en', 'skill_table')]);
  const characters = { ...cn, ...en };
  const rows = ids.sort().map(id => {
    const op = characters[Object.keys(characters).find(key => key.startsWith('char_') && key.endsWith('_' + id))!];
    const indices = ['cqbw', 'tmoris', 'blemsh', 'mizuki'].includes(id) ? [1] : ['orchd2', 'ray', 'excu2', 'lemuen'].includes(id) ? [0, 1] : [0];
    const slots = Object.fromEntries(indices.map(index => [index, op.talents[index].candidates.map(c => ({
      e: Number(c.unlockCondition.phase.slice(-1)), l: c.unlockCondition.level, p: c.requiredPotentialRank + 1,
      // Flametail has a promotion-gated talent with no numeric operands.
      v: fields(id === 'flamtl' && !Array.isArray(c.blackboard) ? [] : c.blackboard),
    }))]));
    const field = id === 'haini' ? 'attack@talent_up' : id === 'svash2' ? 'damage_scale' : id === 'glacus' ? 'atk_scale[drone]' : id === 'morgan' ? 'morgan_s_2.hp_ratio' : undefined;
    const rank = field && skills[op.skills[id === 'svash2' ? 2 : 1].skillId].levels.map(row => {
      const v = fields(row.blackboard);
      if (id === 'svash2' && v['weak[limit]'] !== 2) throw Error('Recheck SilverAsh Fragile duration');
      if (id === 'haini' && v['attack@max_talent_up'] !== 1 + 4 * v[field]) throw Error('Recheck Lucilla stack cap');
      return v[field];
    });
    if (rank?.some(v => !Number.isFinite(v))) throw Error(id + ' missing skill field');
    return '  ' + JSON.stringify(id) + ': ' + JSON.stringify({ slots, rank });
  });
  writeFileSync('config/dps-base-talents.json', '{\n' + rows.join(',\n') + '\n}\n');
}
void main();
