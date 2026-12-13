import fs from 'node:fs';
import { buildSynergyGroups, type SynergyGroup } from '../../lib/techniques/buildSynergyGroups';
import { getAllOperators } from '../../lib/operators/operators';
import { getOperatorVoiceData } from '../../lib/operators/operatorVoices';
import { getSkillList } from '../../lib/operators/operatorTypes';
import { baseSkillDisplayName, talentDisplayName } from '../../lib/operators/operatorIconPaths';

type Sources = Record<string, Record<string, string[]>>;

/** The exact display strings in the reader's English records, without any game logic, audio or ids to translate. */
export function operatorSources(groups: SynergyGroup[] = buildSynergyGroups()) {
  const summons: Record<string, {name: string; description?: string}[]> = JSON.parse(fs.readFileSync('data/operator-summons.json', 'utf8'));
  const records: Sources = {};
  const combat: Record<string, Set<string>> = {};
  const ranks: Record<string, string[][]> = {};
  for (const op of [...getAllOperators()].sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0) || a.name.localeCompare(b.name))) {
    const id = op.internalName;
    if (!id) continue;
    const sections: Record<string, string[]> = {};
    function add(section: string, ...fields: unknown[]) {
      for (const value of fields) if (typeof value === 'string' && value.trim()) (sections[section] ??= []).push(value);
    }
    // Names, mission instructions and descriptions share translation sections, but only
    // effect descriptions can grant a status (e.g. the talent title "Homeward Bound").
    const effects = combat[id] = new Set<string>();
    function effect(section: string, ...fields: unknown[]) {
      add(section, ...fields);
      for (const value of fields) if (typeof value === 'string' && value.trim()) effects.add(value);
    }
    add('profile', op.review?.official);
    effect('traits', ...(typeof op.trait === 'string' ? [op.trait] : Object.values(op.trait ?? {})));
    for (const level of op.potential?.levels ?? []) effect('potentials', level.benefit);
    ranks[id] = [];
    for (const skill of getSkillList(op)) {
      add('skillControls', skill.recoveryType, skill.activationType);
      add('skills', skill.name);
      const descriptions = skill.levels.map(level => level.description).filter((line): line is string => !!line);
      ranks[id].push(descriptions);
      effect('skills', ...descriptions);
      for (const t of skill.techniques ?? []) add('techniques', t.name, t.description);
    }
    for (const t of op.talents ?? []) {
      add('talents', talentDisplayName(t.name));
      for (const row of t.rows) {
        add('talents', talentDisplayName(row.name));
        effect('talents', row.description);
      }
      for (const tip of t.technique ?? []) add('techniques', tip.name, tip.description);
    }
    for (const skill of op.baseSkills ?? []) {
      add('baseSkills', baseSkillDisplayName(skill), skill.description);
      for (const { definition } of skill.keywords ?? []) {
        // A list of names needs only a heading (operatorLinks.ts), never machine translation.
        if (!definition.startsWith('Includes the following Operators:')) add('baseDefinitions', definition);
      }
    }
    for (const mod of op.modules ?? []) {
      add('modules', mod.name, ...Object.values(mod.mission ?? {}));
      for (const stage of mod.stages) {
        const lines = stage.effectText?.split('\n') ?? [];
        const labels = stage.effectLabel?.split(' · ') ?? [];
        effect('modules', ...(labels.length > 1 && lines.length === labels.length ? lines : [stage.effectText]));
      }
    }
    for (const synergy of op.synergies ?? []) effect('synergies', synergy.description);
    // The page quotes other operators' skills and talents under the viewer's own groups.
    const factions = [op.faction, ...(op.umbrellaFactions ?? []), ...(op.connectedFactions ?? [])];
    for (const group of groups) {
      if (group.type === 'class' ? group.name !== op.class : !factions.includes(group.name)) continue;
      for (const entry of group.entries.slice(0, 10)) for (const badge of entry.badges) {
        if (!badge.talentLabel) add('synergies', badge.label);
        effect('synergies', badge.sourceText);
      }
    }
    for (const summon of summons[id] ?? []) {
      add('summons', summon.name);
      effect('summons', summon.description);
    }
    for (const rows of [op.basicInfo, op.physicalExam]) for (const [key, value] of Object.entries(rows ?? {})) add('info', key, value);
    const voice = getOperatorVoiceData(id);
    if (voice) for (const set of [voice, ...(voice.skinVoices ?? [])]) {
      for (const line of set.lines) add('voices', line.title, line.text);
    }
    for (const file of op.files ?? []) add('files', file.section, file.description);
    records[id] = sections;
  }
  return { records, combat, ranks };
}

/** Chinese client text reaches Traditional Chinese after its own alignment checks.
 * Other drafts must preserve literal game values, signed modifiers, and substitutions. */
export function operatorDraftProblem(source: string, translation: string, section: string, lang: string): string | null {
  const tokens = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).sort().join('\n');
  const placeholders = /\{[^{}]*\}/g;
  if (tokens(source, placeholders) !== tokens(translation, placeholders)) return 'placeholder mismatch';
  if (lang !== 'zh-TW' && !['files', 'voices', 'info', 'profile'].includes(section)) {
    const number = /[+−-]?\d+(?:[.,]\d+)*(?:%|‰)?/g;
    if (tokens(source, number) !== tokens(translation, number)) return 'game values changed';
  }
  return null;
}

const rankShape = (line: string) => line.replace(/\d+(?:[.,]\d+)*/g, '#');

/** App and data can publish independently. Carry a reviewed numeric correction
 * alongside the current rank only when the English template identifies one Skill
 * on one operator and the exact same one-value edit exists in its translation.
 * No template or synthesized translation ships to the browser. */
export function reviewedRankVariants(records: Sources, ranks: Record<string, string[][]>) {
  const active = new Set(Object.values(records).flatMap(sections => Object.values(sections).flat()));
  const families = new Map<string, { id: string; levels: string[] } | null>();
  for (const [id, skills] of Object.entries(ranks)) for (const levels of skills) {
    for (const shape of new Set(levels.map(rankShape))) {
      families.set(shape, families.has(shape) ? null : { id, levels: levels.filter(line => rankShape(line) === shape) });
    }
  }
  return (drafts: Record<string, string>) => {
    const extras = new Map<string, Map<string, string>>();
    for (const [line, value] of Object.entries(drafts)) {
      if (active.has(line)) continue;
      const family = families.get(rankShape(line));
      if (!family || new Set(family.levels).size < 2 || operatorDraftProblem(line, value, 'skills', 'strict')) continue;
      const peer = family.levels.find(level => drafts[level] && sameRankEdit(level, line, drafts[level], value));
      if (!peer) continue;
      const variants = extras.get(family.id) ?? new Map();
      variants.set(line, peer);
      extras.set(family.id, variants);
    }
    return extras;
  };
}

function sameRankEdit(previous: string, next: string, localized: string, candidate: string): boolean {
  const number = /[+−-]?\d+(?:[.,]\d+)*(?:%|‰)?/g;
  function difference(before: string, after: string) {
    if (rankShape(before) !== rankShape(after)) return null;
    const oldValues = before.match(number) ?? [];
    const newValues = after.match(number) ?? [];
    if (oldValues.length !== newValues.length) return null;
    const index = oldValues.findIndex((old, i) => old !== newValues[i]);
    if (index < 0 || oldValues.some((old, i) => i !== index && (old !== newValues[i] || old === oldValues[index]))) return null;
    return oldValues[index] + '→' + newValues[index];
  }
  const edit = difference(previous, next);
  return !!edit && edit === difference(localized, candidate);
}
