// Run from a hydrated app root. Optional argument: pinned offline EN/CN tables directory.
import { readFileSync, writeFileSync } from 'node:fs';
import { getAllOperators } from '../../lib/operators/operators';

type Board = { key: string; value: number }[];
type Candidate = { blackboard: Board; requiredPotentialRank: number; talentIndex?: number };
type Part = {
  isToken: boolean;
  validInGameTag: string | null;
  validInMapTag: string | null;
  overrideTraitDataBundle: { candidates: Candidate[] | null };
  addOrOverrideTalentDataBundle: { candidates: Candidate[] | null };
};
type Equipment = { phases: { parts: Part[]; tokenAttributeBlackboard: Record<string, Board> }[] };
const repo = 'ArknightsAssets/ArknightsGamedata';
const revision = JSON.parse(readFileSync('data/upstream.lock.json', 'utf8')).repositories[repo].commit;
async function table(region: string): Promise<Record<string, Equipment>> {
  const file = region + '/battle_equip_table.json';
  if (process.argv[2]) return JSON.parse(readFileSync(process.argv[2] + '/' + file, 'utf8'));
  const response = await fetch('https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + region + '/gamedata/excel/battle_equip_table.json');
  if (!response.ok) throw Error('Missing ' + file);
  return response.json();
}
const fields = (items: Board) => Object.fromEntries((Array.isArray(items) ? items : []).map(({ key, value }) => [key, value]));
function project(equipment: Equipment) {
  return equipment.phases.map(stage => {
    const groups = stage.parts.flatMap(part => {
      if (part.validInGameTag || part.validInMapTag) return [];
      const traits = part.overrideTraitDataBundle.candidates;
      const candidates = traits ?? part.addOrOverrideTalentDataBundle.candidates;
      if (!candidates?.length) return [];
      // Keep each independent part separate. A hidden talent can share its
      // index with another, and each part has its own potential gates.
      return [{
        slot: part.isToken ? 'token' : traits ? 'trait' : String(candidates[0].talentIndex),
        variants: candidates.map(c => ({ p: c.requiredPotentialRank + 1, v: fields(c.blackboard) })),
      }];
    });
    const stats = Object.entries(stage.tokenAttributeBlackboard);
    return { groups, ...(stats.length && { tokenStats: Object.fromEntries(stats.map(([id, list]) => [id, fields(list)])) }) };
  });
}
async function main() {
  const [en, cn] = await Promise.all([table('en'), table('cn')]);
  const rows: string[] = [];
  for (const op of getAllOperators()) {
    if (!op.internalName || !op.stats?.phases.length) continue;
    for (const module of op.modules ?? []) {
      if (module.type !== 'Upgrade' || !module.name || /^(?:ISW|RA|SO)-/i.test(module.name) || !module.stages.length) continue;
      const id = module.moduleId;
      if (!id || !(en[id] ?? cn[id])) throw Error('Unknown module ' + module.name);
      const key = op.internalName.split('_').at(-1) + ':' + module.name.split(':')[0].replace('Δ', 'D');
      rows.push('  ' + JSON.stringify(key) + ': ' + JSON.stringify(project(en[id] ?? cn[id])));
    }
  }
  writeFileSync('config/dps-modules.json', '{\n' + rows.sort().join(',\n') + '\n}\n');
}
void main();
