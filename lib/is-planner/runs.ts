import type { Contract } from '@/lib/ccb/types';
import type { RunControl, RunData, RunItem, RunState } from './runTypes';

export function defaultRunState(_data: RunData): RunState {
  return { squad: '', artifacts: [], choices: {} };
}

function available(item: RunItem, difficulty: number) {
  return (item.minDifficulty == null || difficulty >= item.minDifficulty)
    && (item.maxDifficulty == null || difficulty <= item.maxDifficulty);
}

export const allowedOptions = (control: RunControl, difficulty: number) =>
  control.options.filter(item => available(item, difficulty));
export const allowedSquads = (run: RunData, difficulty: number) =>
  run.squads.filter(item => available(item, difficulty));

/** Each choice belongs to one season. A later version of the same paradigm, hour
 * or epoch replaces its earlier version instead of applying both penalties. */
export function selectedOptions(control: RunControl, ids: string[], difficulty: number) {
  const choices = new Map<string, RunItem>();
  const options = new Map(allowedOptions(control, difficulty).map(item => [item.id, item]));
  for (const id of ids) {
    const item = options.get(id);
    if (item) choices.set(control.multiple ? (item.exclusive || id) : control.id, item);
  }
  return [...choices.values()];
}

export function automaticArtifact(season: number, difficulty: number) {
  if (difficulty !== -1) return;
  if (season === 2) return 'rogue_1_relic_a01';
  if (season === 3) return 'rogue_2_relic_grace_52';
}

/** Adapt only sheet effects to CCB. Keep other effects visible as rules, including
 * random targets, deployment triggers, parts of a hybrid item and choices of route. */
export function runBuffs(run: RunData, state: RunState, difficulty = 0, stage?: { floor: string; kind?: string }) {
  const contracts: Contract[] = [], applied: string[] = [], notes: string[] = [], enemyConditions: string[] = [];
  function include(item: RunItem) {
    const { id, name } = item;
    let { description, effects } = item;
    if (item.requiresFloor && stage?.floor !== item.requiresFloor) effects = undefined;
    if (item.dreadfulOrRemnant && (stage?.floor === 'Remnant' || stage?.kind === 'Dreadful Foe')) {
      effects = [...(effects ?? []), ...item.dreadfulOrRemnant];
    }
    if (item.remnant && stage?.floor === 'Remnant') effects = [...(effects ?? []), ...item.remnant];
    if (item.aspdPerFiveIngots && state.ingots != null && Number.isFinite(state.ingots)) {
      const aspd = Math.floor(Math.max(0, state.ingots) / 5) * item.aspdPerFiveIngots;
      description = '+' + aspd + ' ASPD';
      effects = [{ key: 'char_attribute_add', selector: {}, blackboard: [{ key: 'attack_speed', value: aspd }] }];
    }
    const line = name + ' · ' + description;
    if (effects?.length) {
      contracts.push({ id, runeId: id, name, description, effects, score: 0, group: 'IS',
        exclusion: null, x: 0, y: 0, adjacent: [] });
      applied.push(item.partial ? name : line);
      if (item.partial && effects.some(effect => effect.key.startsWith('enemy_')
        || effect.blackboard.some(field => field.valueStr?.startsWith('enemy_damage_scale')))) {
        enemyConditions.push(line);
      }
    }
    if (!effects?.length || item.partial) notes.push(line);
  }
  const squad = allowedSquads(run, difficulty).find(item => item.id === state.squad);
  if (squad) include(squad);
  const owned = new Set(state.artifacts);
  const automatic = automaticArtifact(run.season, difficulty);
  for (const item of run.artifacts) {
    // Sightseeing and Calm Seas start with Silent Squad. Manual selection never doubles it.
    if (owned.has(item.id) || item.id === automatic) include(item);
  }
  for (const control of run.mechanics) {
    for (const item of selectedOptions(control, state.choices[control.id] ?? [], difficulty)) include(item);
  }
  return { contracts, applied, notes, enemyConditions };
}
