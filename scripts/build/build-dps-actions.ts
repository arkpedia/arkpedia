// Regenerate with node --import tsx scripts/build/build-dps-actions.ts [local directory with en/ and cn/ tables].
// Like build-dps-profiles, consume the game's numeric rank parameters independently of rendered descriptions.
import { readFileSync, writeFileSync } from 'node:fs';
import { damageRules } from '../../lib/dps/damageRules';

const repo = 'ArknightsAssets/ArknightsGamedata';
const revision = JSON.parse(readFileSync('data/upstream.lock.json', 'utf8')).repositories[repo].commit;
const root = process.argv[2];
async function table(region: string, name: string) {
  const file = name + '_table.json';
  if (root) return JSON.parse(readFileSync(root + '/' + region + '/' + file, 'utf8'));
  const response = await fetch('https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + region + '/gamedata/excel/' + file);
  if (!response.ok) throw Error('Missing ' + region + ' ' + file);
  return response.json();
}

type Character = { skills: { skillId: string }[] };
type Skill = { levels: { blackboard: { key: string; value: number }[] }[] };
async function region(name: string) {
  const [normal, patch, skills] = await Promise.all(['character', 'char_patch', 'skill'].map(key => table(name, key)));
  const chars = { ...normal, ...patch.patchChars } as Record<string, Character>;
  return Object.fromEntries(Object.entries(chars).filter(([id, op]) => id.startsWith('char_') && Array.isArray(op.skills)).map(([id, op]) =>
    [id.split('_').at(-1)!, op.skills?.map(slot => skills[slot.skillId] as Skill)]));
}

async function main() {
  const [en, cn] = await Promise.all([region('en'), region('cn')]);
  const output: string[] = [];
  for (const [key, rule] of Object.entries(damageRules)) {
    const [id, slot] = key.split(':');
    const levels = (en[id] ?? cn[id])[Number(slot) - 1].levels;
    const fields = { ...rule.rank, targets: rule.targets };
    const projection: Record<string, number | number[]> = {};
    for (const [name, field] of Object.entries(fields)) {
      if (typeof field !== 'string' || field === 'block' || field === 'area') continue;
      const values = levels.map((level, index) => {
        const value = level.blackboard.find(b => b.key === field)?.value;
        if (value === undefined || !Number.isFinite(value)) throw Error(key + ' rank ' + (index + 1) + ' ' + field);
        return value;
      });
      projection[name] = values.every(v => v === values[0]) ? values[0] : values;
    }
    output.push('  ' + JSON.stringify(key) + ': ' + JSON.stringify(projection));
  }
  writeFileSync('config/dps-actions.json', '{\n' + output.join(',\n') + '\n}\n');
}

void main();
