import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { getBaseSkillIconPath, getSkillIconPath } from '@/lib/operators/operatorIconPaths';
import type { TierCatalogueOperator as Operator } from './catalogue';
import { indexAt, packIndices, packNames, restoreNames, type Indices, type Names } from './makerLabels';

type Kind = 'skins' | 'skills' | 'baseSkills';
type Shape = [rarity: number, art: Operator['art'], skins: number, skills: number, baseSkills: number];
type IdParts = [families: Names, variants: Names, positions: Indices];
interface Items {
  labels: Names;
  ids?: IdParts;
  /** Literal URL, raw skill label, or a base skill that replaces the previous one. */
  art: Record<number, [string] | string | 1>;
}

export interface OperatorRows {
  ids: Names;
  names: Names;
  shapes: Shape[];
  positions: Indices;
  icons: Record<number, string | null>;
  skins: Items;
  skills: Items;
  baseSkills: Items;
  literal: Record<number, Operator>;
}

/** Most base IDs look like meet_spd[020]. Some suffixes have extra leading zeroes.
 * Index both strings, never the numeric spelling. Skin IDs reuse the operator ID. */
function packIds(parts: [string, string][]): IdParts {
  const families = [...new Set(parts.map(([family]) => family))].sort();
  const variants = [...new Set(parts.map(([, variant]) => variant))];
  const row = new Map(families.map((key, i) => [key, i]));
  const column = new Map(variants.map((key, i) => [key, i]));
  return [packNames(families), packNames(variants),
    packIndices(parts.map(([family, variant]) => row.get(family)! * variants.length + column.get(variant)!))];
}

const skillIcon = (operator: string, base: boolean, name: string) =>
  base ? getBaseSkillIconPath(operator, { name }) : getSkillIconPath(operator, name);

function iconReference(url: string, operator: string, base: boolean, label: string, previous?: string): Items['art'][number] {
  try {
    if (base && previous && skillIcon(operator, true, label + 'Replaces' + previous) === url) return 1;
    const prefix = (base ? '/base-skill-icons/' : '/skill-icons/') + operator + ' - ';
    const raw = decodeURIComponent(url).slice(prefix.length, -'.webp'.length);
    if (skillIcon(operator, base, raw) === url) return raw;
  } catch { /* Keep an unusual percent escape or filename verbatim. */ }
  return [url];
}

function packItems(operators: Operator[], kind: Kind): Items {
  const labels: string[] = [], ids: [string, string][] = [];
  const art: Items['art'] = {};
  for (const op of operators) {
    for (const [id, label, url] of op[kind]) {
      const i = labels.length;
      if (kind !== 'skills') {
        const [, family, variant] = (kind === 'skins' ? /@(.+)#(\d+)$/ : /^(.+)\[(\d+)\]$/).exec(String(id))!;
        ids.push([family, variant]);
      }
      if (url !== undefined) art[i] = kind === 'skins' ? [url] : iconReference(url, op.name, kind === 'baseSkills', label, labels[i - 1]);
      labels.push(label);
    }
  }
  return { labels: packNames(labels), ...(ids.length && { ids: packIds(ids) }), art };
}

/** A cursor per category consumes precisely the next operator's list, including empty ones. */
function itemReader<K extends Kind>(data: Items, kind: K) {
  const labels = restoreNames(data.labels);
  const families = data.ids ? restoreNames(data.ids[0]) : [];
  const variants = data.ids ? restoreNames(data.ids[1]) : [];
  let offset = 0;
  return (operatorId: string, name: string, count: number): Operator[K] => {
    const rows = new Array<[string | number, string, string?]>(count);
    for (let j = 0; j < count; j++, offset++) {
      let id: number | string = j + 1;
      if (data.ids) {
        const token = indexAt(data.ids[2], offset);
        const family = families[Math.floor(token / variants.length)], variant = variants[token % variants.length];
        id = kind === 'skins' ? [operatorId, '@', family, '#', variant].join('') : [family, '[', variant, ']'].join('');
      }
      const label = labels[offset], art = data.art[offset];
      if (art === undefined) rows[j] = [id, label];
      else {
        const path = Array.isArray(art) ? art[0] :
          skillIcon(name, kind === 'baseSkills', art === 1 ? label + 'Replaces' + labels[offset - 1] : art)!;
        rows[j] = [id, label, path];
      }
    }
    return rows as Operator[K];
  };
}

function regular(op: Operator) {
  return Object.keys(op).join(',') === 'id,name,rarity,icon,art,skins,skills,baseSkills'
    && op.id.startsWith('char_') && op.name.isWellFormed()
    && op.skills.every(([slot], i) => slot === i + 1)
    && op.skins.every(([id]) => id.startsWith(op.id + '@') && /@.+#\d+$/.test(id))
    && op.baseSkills.every(([id]) => /^.+\[\d+\]$/.test(id));
}

export function packOperators(source: Operator[]): OperatorRows {
  const literal: OperatorRows['literal'] = {}, icons: OperatorRows['icons'] = {};
  const shapes: Shape[] = [], positions = new Map<string, number>();
  const operators = source.filter((op, i) => {
    if (regular(op)) return true;
    literal[i] = op;
    return false;
  });
  const indices = operators.map((op, i) => {
    if (op.icon !== getOperatorIconPath(op)) icons[i] = op.icon;
    const shape: Shape = [op.rarity, op.art, op.skins.length, op.skills.length, op.baseSkills.length];
    const key = JSON.stringify(shape);
    if (!positions.has(key)) positions.set(key, shapes.push(shape) - 1);
    return positions.get(key)!;
  });
  return {
    ids: packNames(operators.map(op => op.id.slice(5))), names: packNames(operators.map(op => op.name)),
    shapes, positions: packIndices(indices), icons,
    skins: packItems(operators, 'skins'), skills: packItems(operators, 'skills'), baseSkills: packItems(operators, 'baseSkills'),
    literal,
  };
}

export function restoreOperators(data: OperatorRows): Operator[] {
  const ids = restoreNames(data.ids), names = restoreNames(data.names);
  const skins = itemReader(data.skins, 'skins'), skills = itemReader(data.skills, 'skills'), base = itemReader(data.baseSkills, 'baseSkills');
  const list = new Array<Operator>(ids.length + Object.keys(data.literal).length);
  let i = 0;
  for (let j = 0; j < list.length; j++) {
    if (data.literal[j]) {
      list[j] = data.literal[j];
      continue;
    }
    const [rarity, art, outfits, actions, buffs] = data.shapes[indexAt(data.positions, i)];
    const id = 'char_' + ids[i], name = names[i];
    const icon = data.icons[i] === undefined ? getOperatorIconPath({ rarity, name }) : data.icons[i];
    list[j] = { id, name, rarity, icon, art: art.slice(), skins: skins(id, name, outfits),
      skills: skills(id, name, actions), baseSkills: base(id, name, buffs) };
    i++;
  }
  return list;
}
