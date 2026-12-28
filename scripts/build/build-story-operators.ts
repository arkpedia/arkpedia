import { buildAliasMap } from '../../lib/operators/operatorAliases';
import { getOperatorIconPath, operatorPortraitFile } from '../../lib/operators/operatorIcon';
import type { Operator } from '../../lib/operators/operatorTypes';
import type { StorySpeaker } from '../../lib/story/nativeStory';
import { BIOGRAPHICAL_NAMES } from '../lib/operator-name-aliases';

// Search-only spellings from the English operator archives. A biography
// can establish a name without establishing who spoke an individual line.
const fullNames: Record<string, string> = {
  char_148_nearl: 'Margaret Nearl', // Blemishine
  char_423_blemsh: 'Maria Nearl', // Blemishine
  char_172_svrash: 'Enciodes SilverAsh', // SilverAsh
  char_174_slbell: 'Enya SilverAsh', // Kjera
  char_245_cello: 'Arturia Giallo', // Virtuosa
};

export interface StoryIdentity {
  id: string;
  name: string;
  icon?: string;
  sources: Set<string>;
  aliases: Set<string>;
}

type OperatorRecord = Pick<Operator, 'name' | 'internalName' | 'alternate' | 'aliases' | 'rarity'>;
type Forms = Record<string, { forms: { name: string; internalName: string }[] }>;

/** Only catalogue relationships and reviewed story IDs establish identity.
 * An operator's searchable names never establish ownership of a line. */
export function operatorIdentities(operators: OperatorRecord[], forms: Forms, labels: Record<string, string>,
  cast: StorySpeaker[], files: Set<string>) {
  const byName = new Map(operators.map(op => [op.name, op]));
  const related = buildAliasMap(operators);
  const bases = new Map<string, string>();
  const assign = (id: string, base: string) => {
    if (bases.has(id) && bases.get(id) !== base) throw Error('Conflicting operator forms: ' + id);
    bases.set(id, base);
  };
  for (const op of operators) {
    if (!op.alternate || !op.internalName) continue;
    for (const name of related[op.name] ?? []) assign(byName.get(name)!.internalName!, op.internalName);
  }
  for (const { forms: group } of Object.values(forms)) {
    for (const { internalName } of group) assign(internalName, group[0].internalName);
  }

  const groups = new Map<string, StoryIdentity>();
  for (const op of operators) {
    const id = op.internalName;
    if (!id || (bases.has(id) && bases.get(id) !== id)) continue;
    const icon = files.has(operatorPortraitFile(op)) ? getOperatorIconPath(op) : undefined;
    groups.set(id, { id, name: op.name, icon, sources: new Set(), aliases: new Set() });
  }
  for (const { internalName: id, name, aliases } of operators) {
    if (!id) continue;
    const group = groups.get(bases.get(id) ?? id);
    if (!group) throw Error('Missing operator base for ' + id);
    group.sources.add(id);
    if (fullNames[id]) group.aliases.add(fullNames[id]);
    for (const alias of [name, ...(aliases ?? []), ...(BIOGRAPHICAL_NAMES[id] ?? [])]) {
      if (alias !== group.name) group.aliases.add(alias);
    }
  }
  const speaking = new Set(cast.map(s => s.id));
  for (const [label, id] of Object.entries(labels)) {
    if (!speaking.has(label)) continue;
    const group = groups.get(bases.get(id) ?? id);
    if (!group || label.startsWith('char_')) throw Error('Invalid story operator label: ' + label + ' → ' + id);
    group.sources.add(label);
  }
  // No empty profiles, even when the catalogue includes a future form.
  return [...groups.values()].filter(group => [...group.sources].some(id => speaking.has(id))
    && (group.sources.size > 1 || group.aliases.size > 0));
}
