import { combatOptions, resetCombatOptions } from './combatOptions';
import { talentOptions } from '@/lib/dps/baseTalents';
import { archiveModuleEligible, moduleData } from '@/lib/dps/modules';
import { buildTargetLimit, defaultSource, normalize, profile, selectedModule, type Build, type Target, type Profile } from '@/lib/dps/calculator';
import { isHealingProfile } from '@/lib/dps/healing';
import { ContentImg } from '@/components/content/ContentImage';
import InfoPopover from '@/components/ui/InfoPopover';
import { getSkillIconPath } from '@/lib/operators/operatorIconPaths';
import { Pick } from './ComparisonPlot';
import { say } from '@/lib/dps/strings';
import { useDpsWords } from './words';
import type { DpsKey } from './strings';
import css from './Dps.module.css';

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);
const baseline = new Set([
  'chen',
  'angel',
  'warmy',
  'nymph',
  'deepcl',
  'otter',
  'ling',
  'phatm2',
  'hsgma2',
  'qiubai',
  'amiya',
  'melan',
  'phonor',
  'cello',
  'yu',
  'thumpy',
  'cairn',
  'oxi',
  'mlyss',
  'ifrit',
  'thorns',
  'vvana',
  'logos',
  'skadi',
  'ulpia',
  'phatom',
]);
// CN-only skills with no English record name yet, named by what they do.
const cnSkills: Record<string, Partial<Record<number, DpsKey>>> = {
  caledo: { 1: 'editor.cnSkill.caledo.1', 2: 'editor.cnSkill.caledo.2' },
  thumpy: { 2: 'editor.cnSkill.thumpy.2', 3: 'editor.cnSkill.thumpy.3' },
  clemnt: { 2: 'editor.cnSkill.clemnt.2', 3: 'editor.cnSkill.clemnt.3' },
  oxi: { 3: 'editor.cnSkill.oxi.3' },
};
const allowsNormal = (p: Profile, survival?: boolean) => !(survival && p.id === 'haruka')
  && (baseline.has(p.id) || !p.skills.length || !!p.basicAttack || isHealingProfile(p));
function updateBuild(b: Build, changes: Partial<Build>, survival?: boolean) {
  const p = profile(b);
  const next = { ...b, ...changes };
  if (!allowsNormal(p, survival) && !p.skills.some((s) => s.slot === next.skill && s.elite <= next.elite))
    next.skill = p.skills.find((s) => !s.useArchiveAction && s.elite <= next.elite)?.slot ?? 0;
  const normalized = normalize(next);
  if (b.skill === normalized.skill) return normalized;
  // An index in one skill's list can mean a different thing in the next.
  return normalize({ ...next, activationIndex: undefined, variableMode: undefined, talentHp: undefined,
    companions: undefined, copyTheft: undefined, copySplits: undefined, copyForm: undefined, copyCount: undefined, copyAtk: undefined, copyFrames: undefined,
    position: undefined, actors: undefined, contacts: undefined });
}
type SkillChoice = { slot: number; name: string; icon?: string | null; shortLabel?: string };

export function SkillButtons({ label, choices, selected, onSelect }: {
  label: string; choices: SkillChoice[]; selected: number; onSelect: (slot: number) => void;
}) {
  const { t } = useDpsWords();
  return <div className={css.skillButtons} role="group" aria-label={label}>
    {choices.map(({ slot, name, icon, shortLabel }) => {
      const short = slot ? t('editor.slot', { slot }) : shortLabel ?? name;
      const fullName = slot ? t('editor.slotNamed', { slot, name }) : name;
      return <button key={slot} type="button" className={'filter-chip ' + css.skillButton}
        aria-label={fullName} title={fullName} aria-pressed={selected === slot} onClick={() => onSelect(slot)}>
        {icon && <ContentImg src={icon} alt="" width={26} height={26} onError={event => {
          event.currentTarget.hidden = true;
        }} />}
        {short}
      </button>;
    })}
  </div>;
}

export function DamageSource({ b, update, survival }: { b: Build; update: (v: Build) => void; survival?: boolean }) {
  const { t, word, rankLabel } = useDpsWords();
  const p = profile(b);
  if (!p.skills.length) return null;
  const options: SkillChoice[] = p.skills
    .filter(s => s.elite <= b.elite && (!survival || (p.id !== 'skadi2' || s.slot !== 3)
      && (!s.useArchiveAction || s.archive?.actions[b.rank - 1]?.kind === 'attack')))
    .map((s) => ({
      slot: s.slot,
      name: cnSkills[p.id]?.[s.slot] ? t(cnSkills[p.id][s.slot]!) : s.name,
      icon: s.icon ?? getSkillIconPath(p.name, s.name),
    }));
  const basic = defaultSource(b);
  const basicKey = 'key' in basic ? basic.key : '';
  if (allowsNormal(p, survival)) options.unshift({
    slot: 0,
    name: word(basic),
    shortLabel: t(basicKey.endsWith('Aura') ? 'editor.short.aura' : basicKey === 'source.normalHeal' ? 'editor.short.heal' : 'editor.short.basic'),
  });
  const skill = p.skills.find(s => s.slot === b.skill);
  const current = options.find(option => option.slot === b.skill);
  const description = skill?.archive?.descriptions[b.rank - 1];
  // Damage mode already shows the selected build’s coverage alongside the result.
  const note = survival && skill?.useArchiveAction && t(skill.archive?.actions[b.rank - 1] ? 'editor.partialModel' : 'editor.noModel');
  return <div className={css.skillPicker}>
    <SkillButtons label={t(isHealingProfile(p) ? 'editor.source' : 'editor.damageSource')} choices={options} selected={b.skill}
      onSelect={slot => {
        if (slot !== b.skill) update(updateBuild(b, { skill: slot, targetCount: 1, customDamage: undefined }, survival));
      }} />
    {current && <div className={css.skillCaption}>
      <span>{current.name}{b.skill > 0 && <small>{rankLabel(b.rank)}</small>}</span>
      {(description || note) && <InfoPopover label={t('editor.skillDetails')}>
        <strong>{current.name}</strong>
        {description?.split('\n').filter(Boolean).map((line, index) => <p key={index}>{line}</p>)}
        {note && <p>{note}</p>}
      </InfoPopover>}
    </div>}
  </div>;
}

export function CustomSkillDamage({ b, update }: { b: Build; update: (v: Build) => void }) {
  const { t, word } = useDpsWords();
  const damage = b.customDamage ?? { type: 'Physical' as const };
  const edit = (value: Partial<NonNullable<Build['customDamage']>>) =>
    update(normalize({ ...b, customDamage: { ...damage, ...value } }));
  const numeric = (key: 'percent' | 'hits' | 'interval', label: string, min: number, max: number, step: number) => (
    <label className={css.field}>
      {label}
      <input type="number" min={min} max={max} step={step} value={damage[key] ?? ''}
        onChange={event => {
          const value = event.currentTarget.valueAsNumber;
          edit({ [key]: Number.isFinite(value) && value > 0 ? Math.max(min, Math.min(max, value)) : undefined });
        }} />
    </label>
  );
  return <details className={css.quickSource}>
    <summary>{t('editor.custom')}</summary>
    <div className={css.fields}>
      <Pick label={t('editor.custom.type')} value={damage.type}
        options={(['Physical', 'Arts', 'True', 'Elemental'] as const).map(type => ({ value: type, label: word(say(`damageType.${type}`)) }))}
        change={type => edit({ type: type as typeof damage.type })} />
      {numeric('percent', t('editor.custom.percent'), 0.1, 10000, 0.1)}
      {numeric('hits', t('editor.custom.hits'), 1, 100, 1)}
      {numeric('interval', t('editor.custom.interval'), 0.1, 1200, 0.1)}
    </div>
    <small>{t('editor.custom.blank')}</small>
  </details>;
}

export function TargetsHit({ b, update }: { b: Build; update: (v: Build) => void }) {
  const { t } = useDpsWords();
  const { maximum, hit, opening, assumptionLimit, clustered } = buildTargetLimit(b);
  if (maximum <= 1) return null;
  return <div className={css.targetCount}>
    <label>
      {t('editor.targets')}
      <input type="number" min={1} max={maximum} step={1} value={b.targetCount ?? 1}
        onChange={event => update(normalize({ ...b, targetCount: event.currentTarget.valueAsNumber }))} />
    </label>
    {!assumptionLimit && <small>{t('editor.targets.max', { count: maximum })}</small>}
    {(clustered || opening > hit) && <InfoPopover label={t('editor.targets.assumptions')}>
      {clustered && <p>{t('editor.targets.clustered')}</p>}
      {opening > hit && <p>{t(b.operator === 'gnosis' ? 'editor.targets.frozen'
        : b.operator === 'qiubai' ? 'editor.targets.sword' : 'editor.targets.opening', { count: hit })}</p>}
    </InfoPopover>}
  </div>;
}
export function BuildStatFields({ b, set, firstPromotion = 0 }: {
  b: Build; set: (changes: Partial<Build>) => void; firstPromotion?: number;
}) {
  const { t } = useDpsWords();
  const p = profile(b);
  return <>
    <Pick
      label={t('editor.promotion')}
      value={b.elite}
      options={range(firstPromotion, p.phases.length - 1).map((v) => ({ label: t('editor.elite', { elite: v }), value: String(v) }))}
      change={(v) => set({ elite: +v })}
    />
    <Pick
      label={t('editor.level')}
      value={b.level}
      options={range(1, p.phases[b.elite].maxLevel)}
      change={(v) => set({ level: +v })}
    />
    <Pick
      label={t('editor.potential')}
      value={b.potential}
      options={range(1, 1 + p.potential.length)}
      change={(v) => set({ potential: +v })}
    />
    <Pick label={t('editor.trust')} value={b.trust ?? 100}
      options={range(0, 200).map(value => ({ label: t('editor.trust.value', { value }), value: String(value) }))}
      change={value => set({ trust: Number(value) })} />
  </>;
}

export default function BuildEditor({ b, update, hideSource, hideModule, survival, cycle }: {
  b: Build; update: (v: Build) => void; hideSource?: boolean; hideModule?: boolean;
  survival?: boolean; cycle?: boolean;
}) {
  const { t, rankLabel } = useDpsWords();
  const p = profile(b);
  const set = (changes: Partial<Build>) => update(updateBuild(b, changes, survival));
  const talent = !survival && archiveModuleEligible(b) ? talentOptions(b, moduleData(b)) : undefined;
  const firstPromotion = hideSource || allowsNormal(p, survival) ? 0 : Math.min(...p.skills.map(skill => skill.elite));
  return (
    <div className={css.editor}>
      <div className={css.fields}>
        <BuildStatFields b={b} set={set} firstPromotion={firstPromotion} />
        {!hideSource && <DamageSource b={b} update={update} survival={survival} />}
        {b.skill > 0 && (
          <Pick
            label={t('editor.skillRank')}
            value={b.rank}
            options={range(
              1,
              Math.min([4, 7, 10][b.elite], p.skills.find((s) => s.slot === b.skill)!.ranks.length),
            ).map((v) => ({ label: rankLabel(v), value: String(v) }))}
            change={(v) => set({ rank: +v })}
          />
        )}
        {!hideModule && p.module && b.elite === 2 && b.level >= p.module.level && (
          <Pick
            label={t('editor.module')}
            value={b.stage ? selectedModule(b)!.name + '/' + b.stage : 'none'}
            options={[
              { value: 'none', label: t('editor.module.none') },
              ...[p.module, p.alternateModule, p.thirdModule].flatMap((mod) =>
                mod
                  ? range(1, mod.stages.length).map((stage) => ({
                      value: mod.name + '/' + stage,
                      label: t(mod.statsOnly && (survival || !archiveModuleEligible(b)) ? 'editor.module.stageStatsOnly' : 'editor.module.stage', { name: mod.name, stage }),
                    }))
                  : [],
              ),
            ]}
            change={(v) =>
              set({
                stage: v === 'none' ? 0 : Number(v.slice(-1)),
                alternateModule: v.split('/')[0] === p.alternateModule?.name,
                thirdModule: v.split('/')[0] === p.thirdModule?.name,
                traitActive: false,
                spCondition: false,
                moduleActive: false,
                moduleTalentActive: talent?.condition && b.moduleTalentActive,
              })
            }
          />
        )}
      </div>
      {(!hideSource || survival) && <CombatConditions b={b} update={update} hideModule={hideModule} survival={survival} cycle={cycle} />}
    </div>
  );
}

/** One list drives the summary and visible controls. No disclosure for
 * builds without a relevant condition. Survival already has its own disclosure. */
export function CombatConditions({ b, update, hideModule, survival, cycle, timeline, target }: {
  timeline?: boolean;
  target?: Target;
  b: Build; update: (v: Build) => void; hideModule?: boolean; survival?: boolean; cycle?: boolean;
}) {
  const { t, word } = useDpsWords();
  const set = (changes: Partial<Build>) => update(updateBuild(b, changes, survival));
  const controls = combatOptions(b, { t, word }, { hideModule, survival, cycle, timeline, target });
  if (!controls.length) return null;
  const labelFor = (control: (typeof controls)[number], text: string) =>
    timeline && control.field === 'stacked' ? text + ' (' + t('breakdown.fixed') + ')' : text;
  const fields = <div className={css.conditionsBody}>
    {controls.map(control => {
      const { field, label } = control;
      if (control.kind === 'toggle') return <label key={field} className="check">
        <input type="checkbox" checked={control.checked} onChange={e => set({ [field]: e.target.checked })} />
        {labelFor(control, label)}
      </label>;
      if (control.kind === 'choice') return <Pick key={field} label={label} value={control.value}
        options={control.options} change={v => set({ [field]: control.decode(v) })} />;
      const { min, max } = control;
      return <label key={field} className={css.field}>{label}
        <input type="number" min={min} max={max} step={1} value={control.value ?? ''} placeholder={control.placeholder ?? '3000'}
          onChange={event => set({ [field]: Math.max(min, Math.min(max, Math.round(event.currentTarget.valueAsNumber))) || undefined })} />
      </label>;
    })}
  </div>;
  if (survival) return fields;
  const summary = controls.map(c => c.summary && labelFor(c, c.summary)).filter(Boolean).join(' · ');
  return <details className={css.conditions}>
    <summary>{t('editor.conditions')} <span>{summary || t('editor.defaults')}</span></summary>
    {fields}
    {timeline && controls.some(c => c.field === 'penetrationStacks') && <small>{t('compare.note.penetration')}</small>}
    <button type="button" className="ghost btn-sm" onClick={() => update(resetCombatOptions(b))}>{t('editor.reset')}</button>
  </details>;
}
