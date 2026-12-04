import { buildTargetLimit, defaultSource, normalize, profile, rankLabel, selectedModule, type Build, type Profile } from '@/lib/dps/calculator';
import { isHealingProfile } from '@/lib/dps/healing';
import { ContentImg } from '@/components/content/ContentImage';
import InfoPopover from '@/components/ui/InfoPopover';
import { getSkillIconPath } from '@/lib/operators/operatorIconPaths';
import { Pick } from './ComparisonPlot';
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
const cnSkills: Record<string, string[]> = {
  caledo: ['Charged strike', 'Multi-target strike'],
  thumpy: ['', 'Glue field', 'Conveyor'],
  clemnt: ['', 'Whirlpool', 'Ammunition'],
  oxi: ['', '', 'Fire waves'],
};
const allowsNormal = (p: Profile, survival?: boolean) => !(survival && p.id === 'haruka')
  && (baseline.has(p.id) || !p.skills.length || !!p.basicAttack || isHealingProfile(p));
function updateBuild(b: Build, changes: Partial<Build>, survival?: boolean) {
  const p = profile(b);
  const next = { ...b, ...changes };
  if (!allowsNormal(p, survival) && !p.skills.some((s) => s.slot === next.skill && s.elite <= next.elite))
    next.skill = p.skills.find((s) => !s.useArchiveAction && s.elite <= next.elite)?.slot ?? 0;
  return normalize(next);
}
type SkillChoice = { slot: number; name: string; icon?: string | null; shortLabel?: string };

export function SkillButtons({ label, choices, selected, onSelect }: {
  label: string; choices: SkillChoice[]; selected: number; onSelect: (slot: number) => void;
}) {
  return <div className={css.skillButtons} role="group" aria-label={label}>
    {choices.map(({ slot, name, icon, shortLabel }) => {
      const short = slot ? 'S' + slot : shortLabel ?? name;
      const fullName = slot ? short + ' · ' + name : name;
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
  const p = profile(b);
  if (!p.skills.length) return null;
  const options: SkillChoice[] = p.skills
    .filter(s => s.elite <= b.elite && (!survival || (p.id !== 'skadi2' || s.slot !== 3)
      && (!s.useArchiveAction || s.archive?.actions[b.rank - 1]?.kind === 'attack')))
    .map((s) => ({
      slot: s.slot,
      name: cnSkills[p.id]?.[s.slot - 1] || s.name,
      icon: s.icon ?? getSkillIconPath(p.name, s.name),
    }));
  const basic = defaultSource(b);
  if (allowsNormal(p, survival)) options.unshift({
    slot: 0,
    name: basic,
    shortLabel: basic.endsWith('aura') ? 'Aura' : basic === 'Normal heal' ? 'Heal' : 'Basic',
  });
  const skill = p.skills.find(s => s.slot === b.skill);
  const current = options.find(option => option.slot === b.skill);
  const description = skill?.archive?.descriptions[b.rank - 1];
  const note = skill?.useArchiveAction && (skill.archive?.actions[b.rank - 1]
    ? 'Partial model. Special effects may be excluded.'
    : 'No automatic model. Enter custom damage to compare.');
  return <div className={css.skillPicker}>
    <SkillButtons label={isHealingProfile(p) ? 'Source' : 'Damage source'} choices={options} selected={b.skill}
      onSelect={slot => {
        if (slot !== b.skill) update(updateBuild(b, { skill: slot, targetCount: 1, customDamage: undefined }, survival));
      }} />
    {current && <div className={css.skillCaption}>
      <span>{current.name}{b.skill > 0 && <small>{rankLabel(b.rank)}</small>}</span>
      {(description || note) && <InfoPopover label="Skill details">
        <strong>{current.name}</strong>
        {description?.split('\n').filter(Boolean).map((line, index) => <p key={index}>{line}</p>)}
        {note && <p>{note}</p>}
      </InfoPopover>}
    </div>}
  </div>;
}

export function CustomSkillDamage({ b, update }: { b: Build; update: (v: Build) => void }) {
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
    <summary>Enter custom damage</summary>
    <div className={css.fields}>
      <Pick label="Damage type" value={damage.type} options={['Physical', 'Arts', 'True', 'Elemental']}
        change={type => edit({ type: type as typeof damage.type })} />
      {numeric('percent', '% of base ATK per hit', 0.1, 10000, 0.1)}
      {numeric('hits', 'Hits per action', 1, 100, 1)}
      {numeric('interval', 'Seconds between actions', 0.1, 1200, 0.1)}
    </div>
    <small>Leave the interval blank to compare damage per cast.</small>
  </details>;
}

export function TargetsHit({ b, update }: { b: Build; update: (v: Build) => void }) {
  const { maximum, hit, opening, assumptionLimit, clustered } = buildTargetLimit(b);
  if (maximum <= 1) return null;
  return <div className={css.targetCount}>
    <label>
      Targets hit
      <input type="number" min={1} max={maximum} step={1} value={b.targetCount ?? 1}
        onChange={event => update(normalize({ ...b, targetCount: event.currentTarget.valueAsNumber }))} />
    </label>
    {!assumptionLimit && <small>Max {maximum}</small>}
    {(clustered || opening > hit) && <InfoPopover label="Target count assumptions">
      {clustered && <p>All enemies are within each blast.</p>}
      {opening > hit && <p>The opening hit uses this count. Skill attacks hit up to {hit} blocked enemies.</p>}
    </InfoPopover>}
  </div>;
}
export function BuildStatFields({ b, set, firstPromotion = 0 }: {
  b: Build; set: (changes: Partial<Build>) => void; firstPromotion?: number;
}) {
  const p = profile(b);
  return <>
    <Pick
      label="Promotion"
      value={b.elite}
      options={range(firstPromotion, p.phases.length - 1).map((v) => ({ label: 'Elite ' + v, value: String(v) }))}
      change={(v) => set({ elite: +v })}
    />
    <Pick
      label="Level"
      value={b.level}
      options={range(1, p.phases[b.elite].maxLevel)}
      change={(v) => set({ level: +v })}
    />
    <Pick
      label="Potential"
      value={b.potential}
      options={range(1, 1 + p.potential.length)}
      change={(v) => set({ potential: +v })}
    />
    <Pick label="Trust" value={b.trust ?? 100}
      options={range(0, 200).map(value => ({ label: value + '%', value: String(value) }))}
      change={value => set({ trust: Number(value) })} />
  </>;
}

export default function BuildEditor({ b, update, hideSource, hideModule, survival, cycle }: {
  b: Build; update: (v: Build) => void; hideSource?: boolean; hideModule?: boolean;
  survival?: boolean; cycle?: boolean;
}) {
  const p = profile(b);
  const set = (changes: Partial<Build>) => update(updateBuild(b, changes, survival));
  const firstPromotion = hideSource || allowsNormal(p, survival) ? 0 : Math.min(...p.skills.map(skill => skill.elite));
  const toggle = (label: string, checked: boolean, fn: (v: boolean) => void) => (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => fn(e.target.checked)} />
      {label}
    </label>
  );
  return (
    <div className={css.editor}>
      <div className={css.fields}>
        <BuildStatFields b={b} set={set} firstPromotion={firstPromotion} />
        {!hideSource && <DamageSource b={b} update={update} survival={survival} />}
        {b.skill > 0 && (
          <Pick
            label="Skill rank"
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
            label="Module"
            value={b.stage ? selectedModule(b)!.name + '/' + b.stage : 'none'}
            options={[
              { value: 'none', label: 'No module' },
              ...[p.module, p.alternateModule, p.thirdModule].flatMap((mod) =>
                mod
                  ? range(1, mod.stages.length).map((stage) => ({
                      value: mod.name + '/' + stage,
                      label: mod.name + ' · Lv ' + stage + (mod.statsOnly ? ' · Stats only' : ''),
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
              })
            }
          />
        )}
        {p.id === 'qiubai' && (
          <Pick
            label="Target control"
            value={b.control}
            options={[
              { label: 'No control', value: 'none' },
              { label: 'Slow or Bind', value: 'one' },
              { label: 'Slow and Bind', value: 'both' },
            ]}
            change={(v) => set({ control: v as Build['control'] })}
          />
        )}
        {p.id === 'haruka' && b.skill === 2 && !cycle && (
          <Pick label="Skill activation" value={b.firstHealingCast ? 'first' : 'later'}
            options={[{ label: 'First activation', value: 'first' }, { label: 'Second activation onward', value: 'later' }]}
            change={value => set({ firstHealingCast: value === 'first' })} />
        )}
        {p.id === 'lumen' && b.skill === 3 && !survival && (
          <Pick label="Ally status" value={b.healingTargetHasStatus ? 'cleanse' : 'clear'}
            options={[{ label: 'No status to cleanse', value: 'clear' }, { label: 'Every heal cleanses', value: 'cleanse' }]}
            change={value => set({ healingTargetHasStatus: value === 'cleanse' })} />
        )}
        {p.id === 'lumen' && !survival && (
          <Pick label="Ally distance" value={b.distantHealingTarget ? 'far' : 'near'}
            options={[{ label: 'Nearby', value: 'near' }, { label: 'Distant', value: 'far' }]}
            change={value => set({ distantHealingTarget: value === 'far' })} />
        )}
      </div>
      {p.id === 'skadi2' && (
        <>
          {toggle('Abyssal Hunter in range', !!b.abyssalAlly, value => set({ abyssalAlly: value }))}
          {b.stage > 0 && !b.alternateModule && toggle('Two or more other allies in range', !!b.twoAlliesInRange,
            value => set({ twoAlliesInRange: value }))}
        </>
      )}
      {p.id === 'susuro' && !survival && (
        <>
          {b.elite > 0 && toggle('Ally costs 10 DP or less', !!b.lowCostHealingTarget, value => set({ lowCostHealingTarget: value }))}
          {b.stage > 0 && toggle('Ally below 50% HP', !!b.healingTargetBelowHalf, value => set({ healingTargetBelowHalf: value }))}
        </>
      )}
      {p.id === 'phatm2' &&
        b.skill === 2 &&
        toggle('Plot Blood’s Whisper ticks', b.plotSummon, (v) => set({ plotSummon: v }))}
      {p.id === 'angel' && b.stage > 0 &&
        toggle(b.alternateModule ? 'Ground enemy in range' : 'Attacking an aerial target', b.traitActive, (v) => set({ traitActive: v }))}
      {!hideModule && p.id === 'agoat2' && b.stage > 0 && b.alternateModule &&
        toggle('Ally with Elemental Injury in range', b.traitActive, value => set({ traitActive: value }))}
      {p.id === 'angel' && b.alternateModule && b.stage >= 2 && (
        <Pick label="DEF ignore stacks" value={b.penetrationStacks ?? 0}
          options={range(0, selectedModule(b)!.stages[b.stage - 1].talents[0][0].values.max_stack_cnt)}
          change={v => set({penetrationStacks: +v})} />
      )}
      {p.id === 'skadi' &&
        b.stage > 0 &&
        toggle(b.alternateModule ? 'Attacking a blocked target' : 'After revival', b.traitActive, (v) =>
          set({ traitActive: v }),
        )}
      {p.id === 'phatom' &&
        b.stage > 0 &&
        b.alternateModule &&
        toggle('No adjacent allies · clone undeployed', b.traitActive, (v) => set({ traitActive: v }))}
      {p.id === 'hsgma2' && (
        <>
          {toggle('Maximum Tenacity', b.tenacity, (v) => set({ tenacity: v }))}
          {b.skill === 3 && toggle('Last stand', b.lastStand, (v) => set({ lastStand: v }))}
        </>
      )}
      {p.id === 'qiubai' &&
        b.skill === 3 &&
        toggle('Maximum ASPD stacks', b.stacked, (v) => set({ stacked: v }))}
      {p.id === 'rfrost' &&
        b.skill === 2 &&
        toggle('Target within Frost’s attack range', b.trapInRange, (v) => set({ trapInRange: v }))}
      {['robin', 'doroth', 'rfrost', 'wulfen'].includes(p.id) &&
        b.stage > 0 &&
        toggle('Enhanced trap', b.lastStand, (v) => set({ lastStand: v }))}
    </div>
  );
}
