import type { BaseSkill, Operator, OperatorModule, Talent } from '../operators/operatorTypes';
import type { RecordTextFile, RecordTextLanguage } from './officialRecordText';

// The record stores English control values independently of its description.
// An automatic SP recovery and an automatic activation are different labels.
const controls: Record<RecordTextLanguage, Record<string, string>> = {
  ja: { 'Auto Recovery': '自然回復', 'Offensive Recovery': '攻撃回復', 'Defensive Recovery': '被撃回復', Auto: '自動発動', Manual: '手動発動', Passive: 'パッシブ' },
  ko: { 'Auto Recovery': '자연 회복', 'Offensive Recovery': '공격 회복', 'Defensive Recovery': '피격 회복', Auto: '자동 발동', Manual: '수동 발동', Passive: '패시브' },
  'zh-CN': { 'Auto Recovery': '自动回复', 'Offensive Recovery': '攻击回复', 'Defensive Recovery': '受击回复', Auto: '自动触发', Manual: '手动触发', Passive: '被动' },
};

export function nativeControl(lang: RecordTextLanguage | null, value: string | null | undefined) {
  return lang && value && Object.hasOwn(controls[lang], value) ? controls[lang][value] : null;
}

function named<T>(records: Record<string, T> | undefined, id: string | undefined) {
  return records && id && Object.hasOwn(records, id) ? records[id] : undefined;
}

const present = (text: string | null | undefined) => !!text?.trim();

/** A client file can be partial. Keep credits wherever the displayed fields
 * still include a fan translation, even if other sections have official text. */
export function recordCoverage(file: RecordTextFile | null) {
  const traitPhase = (stage: string | null) => {
    const own = file?.trait;
    return stage === null ? typeof own === 'string' && present(own)
      : typeof own === 'object' && present(named(own, stage));
  };
  const talentRow = (at: [number, number] | undefined) => {
    const own = at && file?.talents?.[at[0]];
    return !!at && present(own?.name) && present(own?.rows[at[1]]);
  };
  const moduleStage = (id: string | undefined, index: number) => {
    const own = named(file?.modules, id);
    const effects = own?.stages?.[index]?.effects;
    return present(own?.name) && !!effects?.length && effects.every(effect => present(effect.text)
      && (effect.kind === 'newTrait' || effect.kind === 'traitImproved' || present(effect.name)));
  };
  return {
    skill(slot: number, rank: number, recovery: string | null, activation: string | null) {
      const own = file?.skills?.[slot];
      return !!file && present(own?.name) && present(own?.levels[rank])
        && [recovery, activation].every(value => !value || !!nativeControl(file.lang, value));
    },
    traitPhase,
    trait(trait: Operator['trait']) {
      if (!trait) return true;
      if (typeof trait === 'string') return traitPhase(null);
      return Object.keys(file?.trait ?? {}).length === Object.keys(trait).length && Object.keys(trait).every(traitPhase);
    },
    talentRow,
    talents(talents: Talent[]) {
      return talents.every((talent, index) => {
        const own = file?.talents?.[index];
        return !!own && present(own.name) && own.rows.length === talent.rows.length
          && talent.rows.every((row, i) => (!row.description || present(own.rows[i])) && (!row.name || present(own.rowNames?.[i])));
      });
    },
    potentials(levels: Operator['potential']['levels']) {
      return levels.every((_, i) => present(file?.potentials?.[i]));
    },
    baseSkills(entries: Pick<BaseSkill, 'buffId' | 'description'>[]) {
      return entries.every(entry => {
        const own = named(file?.baseSkills, entry.buffId);
        return present(own?.name) && (!entry.description || present(own?.description));
      });
    },
    moduleStage,
    module(module: OperatorModule) {
      const own = named(file?.modules, module.moduleId);
      if (!own || !present(own.name)) return false;
      const missions = Object.entries(module.mission ?? {});
      if (!missions.every(([key, text]) => !text || (key === 'requirement1' && present(own.missions?.[0]))
        || (key === 'requirement2' && present(own.missions?.[1])))) return false;
      return (own.stages?.length ?? 0) === module.stages.length && module.stages.every((stage, i) =>
        !stage.effectText?.trim() || moduleStage(module.moduleId, i));
    },
  };
}
