import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { isProcAverage } from '@/lib/dps/randomProcs';
import ImportDialog from '@/components/account/ImportDialog';
import InfoPopover from '@/components/ui/InfoPopover';
import NumberInput from '@/components/ui/NumberInput';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useFresh } from '@/lib/ui/useFresh';
import { ContentImg } from '@/components/content/ContentImage';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect, { ChevronGlyph } from '@/components/ui/StyledSelect';
import {
  buildConditions,
  calculate,
  defaultSource,
  profile,
  selectedModule,
  type Build,
  type DamageType,
  type Target,
} from '@/lib/dps/calculator';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { inEnglish, say } from '@/lib/dps/strings';
import { utilityKind } from '@/lib/dps/utilitySkills';
import { nightmareDuration } from '@/lib/dps/geometryRamps';
import { firstBurst } from '@/lib/dps/breakpoints';
import { chartControls, isHealingMetric, usesEnemyTarget, type ChartMetric as Metric, type DefenseAxis } from '@/lib/dps/controls';
import { healingMeasures, maxHealingAllies } from '@/lib/dps/healing';
import { damageBasis, dpsLabel, sharedDamageBasis } from '@/lib/dps/damageLabels';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, fullFightDamageTimeline, timelineSteps, simulateEnemyHp, type DamageEnemy } from '@/lib/dps/damageTimeline';
import { frame, framesPerSecond } from '@/lib/dps/skillCasts';
import type { EnemyFightPhase } from '@/lib/dps/enemyFightPhases';
import { renderComparisonImage, type ImageView } from '@/lib/dps/comparisonImage';
import { hpAt } from '@/lib/dps/survival';
import DamageTimelinePlot from './DamageTimelinePlot';
import { useDpsWords } from './words';
import css from './Dps.module.css';

const colorTokens = ['--teal', '--amber', '--cat-blue', '--rarity-4', '--cat-orange', '--status-positive'];
const colorToken = (index: number) => colorTokens[index % colorTokens.length];
export const color = (index: number) => 'var(' + colorToken(index) + ')';
export const fmt = (n: number | null) =>
  n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
export function Pick({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string | number;
  options: (string | number | { value: string; label: string })[];
  change: (s: string) => void;
}) {
  return (
    <div className={css.field}>
      <span>{label}</span>
      <StyledSelect
        label={label}
        value={String(value)}
        onChange={change}
        options={options.map((o) => (typeof o === 'object' ? o : { label: String(o), value: String(o) }))}
      />
    </div>
  );
}
const chartViews = ['curve', 'bars', 'damage-time', 'timeline'] as const;
const timelineLengths = [15, 30, 45, 60, 90, 120];
export type ChartView = (typeof chartViews)[number];
type Words = ReturnType<typeof useDpsWords>;
function resultValue(result: ReturnType<typeof calculate>, metric: Exclude<Metric, 'seconds' | 'repeat'>,
  build: Build, target: Target, allies = 1) {
  if (!result.available || (result.friendlyFire && !result.damage)
    || (metric === 'damage' || metric === 'damagePerHit') && result.healing && result.damage === 0) return null;
  if (metric === 'totalSkillDamage') return build.skill ? damagePerActivation(build, target, result) : null;
  if (isHealingMetric(metric)) return result.healing ? healingMeasures(build, result.healing, allies)[metric] : null;
  return result[metric];
}
function measure(b: Build, t: Target, metric: Metric) {
  return metric === 'seconds' || metric === 'repeat'
    ? firstBurst(b, t, 'build')[metric]
    : resultValue(calculate(b, t), metric, b, t);
}
function seriesLabels(builds: Build[], { t, word, rankLabel: rankWords }: Words) {
  const descriptions = builds.map((b) => [
    word(say('build.level', { elite: b.elite, level: b.level })),
    word(say('build.potential', { potential: b.potential })),
    word(b.stage ? say('build.module', { name: selectedModule(b)!.name, stage: b.stage }) : say('build.noModule')),
    b.operator === 'phatm2' && b.skill === 2 ? word(say(b.plotSummon ? 'summon.bloodsWhisper' : 'source.skillAttacks')) : '',
    word(buildConditions(b), ' · '),
  ]);
  return builds.map((b, i) => {
    const peers = builds.flatMap((peer, j) =>
      peer.operator === b.operator && peer.skill === b.skill ? [descriptions[j]] : [],
    );
    const differences = descriptions[i].filter((value, k) => peers.some((peer) => peer[k] !== value));
    return [
      b.skill ? t('series.skill', { name: profile(b).name, slot: b.skill, rank: rankWords(b.rank) })
        : t('series.basic', { name: profile(b).name, source: word(defaultSource(b)) }),
      (b.targetCount ?? 1) > 1 ? word(say('build.targets', { count: b.targetCount! })) : '',
      ...differences,
    ]
      .filter(Boolean)
      .join(' · ');
  });
}
const isPerSource = (metric: Metric): metric is 'damage' | 'injury' => metric === 'damage' || metric === 'injury';
function metricValue({ t, word }: Words, value: number | null, metric: Metric, result: ReturnType<typeof calculate>) {
  if (value === null) return '—';
  return isPerSource(metric) ? t(`amount.${metric}.basis`, { value: fmt(value), basis: word(damageBasis(result)) })
    : t(`amount.${metric}`, { value: fmt(value) });
}
function targetDelta({ t }: Words, value: number, baseline: number, metric: Metric, reference: number) {
  const delta = value - baseline;
  const magnitude = fmt(Math.abs(delta));
  if (magnitude === '0') return t('delta.same', { reference });
  if (metric === 'seconds' || metric === 'repeat')
    return t(delta < 0 ? 'delta.faster' : 'delta.slower', { value: magnitude, reference });
  return t(delta > 0 ? 'delta.more' : 'delta.less', { amount: t(`amount.${metric}`, { value: magnitude }), reference });
}
type Result = ReturnType<typeof calculate>;

// Snapshot rates can be deterministic even when the total averages procs.
export function procCaption(result: Result, { t }: Words, allies: number) {
  const averages = result.note.filter(isProcAverage);
  if (!averages.length) return '';
  if (averages.every(note => 'key' in note && note.key === 'heal.ansel') && allies < 2) return '';
  if (averages.every(note => 'key' in note && note.key === 'recovery.chen')) return t('coverage.averageRecovery');
  return t(averages.every(note => 'key' in note && note.key.startsWith('timing.'))
    ? 'coverage.averageTotal' : 'coverage.average');
}

export function activeWindow(b: Build, result: Result, { t }: Words, healing = false) {
  if (!result.available || result.custom || !b.skill) return '';
  const utility = utilityKind(b);
  if (utility === 'pause' || utility === 'continue') return t('row.normalAttacks');
  const skill = b.character.skills.find(s => s.slot === b.skill);
  const rank = skill?.ranks[b.rank - 1];
  const plan = healing ? result.healingTiming : result.timing;
  if (plan?.kind === 'unbounded' && b.activationIndex) return t('survival.effect.unlimited');
  if (plan?.kind === 'ammo') return t('coverage.ammo', { count: fmt(plan.ammo) });
  if (plan?.kind === 'attack' || plan?.kind === 'tick' || plan?.kind === 'regeneration') {
    const span = t('coverage.active', { seconds: fmt((plan.duration - plan.delay) / framesPerSecond) });
    if (plan.expectedCount != null) return span + ' · ' + t('coverage.expected', { count: fmt(plan.expectedCount) });
    return !plan.count ? span : span + ' · ' + t(plan.kind === 'tick' ? 'coverage.pulses' : 'coverage.activations', { count: fmt(plan.count) });
  }
  if (skill?.archive?.actions[b.rank - 1]?.permanent || b.operator === 'hsgma2' && b.skill === 1 && rank?.duration === -1)
    return t('survival.effect.unlimited');
  return rank && rank.duration > 0 ? t('coverage.active', { seconds: fmt(rank.duration) }) : '';
}

/** Only the engine can identify a uniform hit. Mixed actions use their resolved
 * damage instead of applying the same multiplier or defense to every component. */
function ActionMath({ result: r }: { result: Result }) {
  const { t, word } = useDpsWords();
  const channels = (Object.keys(r.components) as DamageType[]).filter(type => r.components[type] > 0);
  const mixed = channels.length > 1;
  const hit = mixed ? undefined : r.hit;
  const physical = hit?.type === 'Physical';
  const floor = hit && (physical ? hit.beforeDefense - hit.def < hit.beforeDefense * .05 : hit.res > 95);
  const repeated = !mixed && r.strikes > 1 && !r.empowered;
  return <>
    <dl>
      <div><dt>{t('coverage.source')}</dt>
        <dd>{hit && r.base > 0 && r.atk !== r.base && r.sourceAtk === r.atk &&
          fmt(r.base) + ' × ' + fmt(r.atk / r.base) + ' = '}{fmt(r.sourceAtk)}</dd></div>
      {hit && <>
        <div><dt>{t(physical ? 'coverage.beforeDef' : 'coverage.beforeRes')}</dt>
          <dd>{fmt(r.atk)} × {fmt(hit.multiplier)} = {fmt(hit.beforeDefense)}</dd></div>
        <div><dt>{t(floor ? 'coverage.hitFloor' : physical ? 'coverage.afterDef' : 'coverage.afterRes')}</dt>
          <dd>{fmt(hit.beforeDefense)} {floor ? '× 5%' : physical ? '− ' + fmt(hit.def) :
            '× (1 − ' + fmt(hit.res) + '%)'} = {fmt(r.damagePerHit)}</dd></div>
      </>}
      <div><dt>{t('metric.damage', { basis: word(damageBasis(r)) })}</dt>
        <dd>{mixed && channels.map(type => t('details.effect', {
          amount: fmt(r.components[type]), type: word(say(`damageType.${type}`)),
        })).join(' + ') + ' = '}{repeated && fmt(r.damagePerHit) + ' × ' + r.strikes + ' = '}{fmt(r.damage)}</dd></div>
      {r.interval && r.dps !== null && <div><dt>{t('coverage.seconds')}</dt>
        <dd>{fmt(r.damage)} ÷ {t('unit.seconds', { value: fmt(r.interval) })} = {fmt(r.dps)}</dd></div>}
      {r.effects.map((effect, i) => <div key={i}>
        <dt>{word(effect.label)} · {word(effect.condition)}
          {!!r.timing?.count && ' · ' + t(effect.activation ? 'coverage.included' : 'coverage.excluded')}</dt>
        <dd>{t('details.effect', { amount: fmt(effect.amount), type: word(say(`damageType.${effect.type}`)) })}
          {effect.activation?.targets && effect.activation.targets > 1
            ? ' × ' + effect.activation.targets + ' = ' + fmt(effect.amount * effect.activation.targets) : ''}</dd>
      </div>)}
    </dl>
    {repeated && !hit && <small>{t('coverage.mean')}</small>}
    {r.dps !== null && <small>{t('coverage.secondsHint')}</small>}
    {r.coverage === 'partial' && !r.note.length && <small>{t('coverage.limits')}</small>}
  </>;
}

function ResultNotes({ result, showMath, estimate }: { result: Result; showMath: boolean; estimate: string }) {
  const { t, word } = useDpsWords();
  // Position and actor selections are already beside the headline.
  const notes = result.note.filter(note => !('key' in note) || note.key !== 'scenario.mode');
  if (!showMath && !estimate && !notes.length) return null;
  return (
    <details className={css.calculation}>
      <summary>{t(showMath ? 'coverage.explain' : 'coverage.assumptions')}</summary>
      {estimate && <small>{estimate}</small>}
      {showMath && <ActionMath result={result} />}
      {notes.length > 0 && <ul className={css.assumptions}>
        {notes.map((note, i) => <li key={i}>{word(note)}</li>)}
      </ul>}
    </details>
  );
}

export default function ComparisonPlot({
  builds,
  results,
  timelineModels,
  chosenView,
  setView,
  target,
  targetName,
  targetNote,
  damageEnemy,
  enemyAttackInterval,
  timelineRef,
  baselineId,
  allies,
  setAllies,
}: {
  builds: Build[];
  results: Result[];
  timelineModels: ReturnType<typeof damageTimeline>[];
  chosenView: ChartView;
  setView: (view: ChartView) => void;
  target: Target;
  targetName: string;
  targetNote?: string;
  damageEnemy?: DamageEnemy;
  enemyAttackInterval?: number;
  timelineRef: RefObject<HTMLTableElement | null>;
  baselineId?: number;
  allies: number;
  setAllies: (allies: number) => void;
}) {
  const words = useDpsWords();
  const { t, word, model } = words;
  const axisLabel = (value: DefenseAxis) => t(`axis.${value}`);
  const [chosenAxis, setAxis] = useState<DefenseAxis>();
  const [chosenMetric, setMetric] = useState<Metric>();
  /* When the reader changes what the chart shows (its view, axis or measure), the curves draw
     in left to right and the bars grow in (styles/core/motion.css); a build or target recomputed
     redraws in place, its bars gliding to their new lengths. Keyed on the reader's own choices,
     never on what the page derives from builds arriving, so nothing draws on load. */
  // 700ms: past the ninth bar's growth (8 x 40ms, then --dur-2).
  const drawn = useFresh({ shown: `${chosenView}|${chosenAxis}|${chosenMetric}` }, true, 700).mark('shown');
  const basis = word(sharedDamageBasis(results.filter(usesEnemyTarget)));
  const metrics: Record<Metric, string> = {
    seconds: t('metric.seconds'),
    repeat: t('metric.repeat'),
    dps: word(dpsLabel(builds)),
    damage: t('metric.damage', { basis }),
    damagePerHit: t('metric.damagePerHit'),
    totalSkillDamage: t('metric.totalSkillDamage'),
    hps: t('metric.hps'),
    healingPerHeal: t('metric.healingPerHeal'),
    totalHealing: t('metric.totalHealing'),
    elementalPerHeal: t('metric.elementalPerHeal'),
    elementalPerSecond: t('metric.elementalPerSecond'),
    totalElementalRecovery: t('metric.totalElementalRecovery'),
    injuryBarrier: t('metric.injuryBarrier'),
    injuryRate: t('metric.injuryRate'),
    injury: t('metric.injury', { basis }),
  };
  const setup = useMemo(() => chartControls(builds, target, chosenMetric), [builds, target, chosenMetric]);
  const { metric, defaultMetric, axes } = setup;
  const views = chartViews.filter(value => value === 'bars'
    || (value === 'curve' && axes.length > 0)
    || (value === 'damage-time' && timelineModels.some(Boolean))
    || (value === 'timeline' && !isHealingMetric(metric) && setup.burstTimeline))
    .map(value => ({ value, label: t(`view.${value}`) }));
  const view = views.some(option => option.value === chosenView) ? chosenView : 'bars';
  const showingDamageTime = view === 'damage-time';
  const names = useMemo(() => seriesLabels(builds, words), [builds, words]);
  const defaultAxis = axes[0] ?? 'def';
  const manualAxis = chosenAxis && axes.includes(chosenAxis) ? chosenAxis : undefined;
  const axis = manualAxis ?? defaultAxis;
  const [inspection, setInspection] = useState<{ target: Target; axis: DefenseAxis; value: number } | null>(null);
  const inspect = (value: number) => setInspection({ target, axis, value });
  const [limits, setLimits] = useState<Partial<Record<DefenseAxis, number>>>({});
  const defaultRange = axis === 'def' ? Math.max(3000, Math.ceil(target.def / 500) * 500) : Math.max(100, target[axis]);
  const range = limits[axis] ?? defaultRange;
  const inspected = inspection?.target === target && inspection.axis === axis;
  const probe = view === 'curve' ? Math.min(range, inspected ? inspection.value : target[axis]) : target[axis];
  const [chosenZoom, setZoom] = useState('full');
  const clipId = useId();
  const timing = metric === 'seconds' || metric === 'repeat';
  const zoom = !timing && chosenZoom.startsWith('s') ? 'full' : chosenZoom;
  const points = useMemo(() => Array.from({ length: 61 }, (_, i) => (i * range) / 60), [range]);
  const curves = useMemo(
    () =>
      view === 'curve'
        ? builds.map((b) => points.map((x) => measure(b, { ...target, [axis]: x }, metric)))
        : [],
    [view, builds, points, target, axis, metric],
  );
  const targetMetric = view === 'timeline' ? 'seconds' : metric;
  const showingHealing = !showingDamageTime && isHealingMetric(targetMetric);
  const scenarioName = showingHealing ? t('scenario.allies', { count: allies }) : targetName;
  const targetBursts = useMemo(
    () => (view === 'timeline' || timing ? builds.map((b) => firstBurst(b, target, 'build')) : []),
    [view, timing, builds, target],
  );
  const targetValues = results.map((r, i) =>
    targetMetric === 'seconds' || targetMetric === 'repeat' ? targetBursts[i][targetMetric] : resultValue(r, targetMetric, builds[i], target, allies),
  );
  const encounterNotes = builds.map((b, i) => {
    if (results[i].custom) return;
    const utility = results[i].note.find(note => 'key' in note && note.key.startsWith('utility.'));
    if (utility) return word(utility);
    switch (b.operator + ':' + b.skill) {
      case 'nightm:2': return t('row.nightmare', { span: nightmareDuration(b.rank) });
      case 'sntlla:2': return t('row.icicles');
      case 'yato2:3': return t('row.dash');
      case 'orchd2:3': return t('row.arrow', { span: fmt(timelineModels[i]?.skill?.duration ?? 0) });
      case 'catap2:1': return t('row.morph', { count: b.mercenaryCharges ?? 1 });
      case 'clemnt:3': return t('row.shell');
    }
  });
  const totalNotes = results.map((r, i) => {
    if (showingDamageTime || targetValues[i] === null) return '';
    if (encounterNotes[i] && !showingHealing) return encounterNotes[i];
    if (targetMetric === 'totalSkillDamage') {
      if (r.timing?.bombardments != null || r.timing?.expectedHits != null || r.timing?.expectedCount != null || r.timing?.overloadCount != null
        || r.note.some(note => 'key' in note && (note.key === 'scenario.average' || note.key === 'scenario.long')))
        return t('coverage.expectedEstimate');
      if (r.timing?.count) return t('coverage.totalEstimate');
      if (timelineModels[i]?.skill) return t('coverage.rateEstimate');
    }
    if ((targetMetric === 'totalHealing' || targetMetric === 'totalElementalRecovery') && r.healing?.direct) {
      if (r.healingTiming?.expectedHits != null) return t('coverage.expectedEstimate');
      if (r.healingTiming?.count) return t('coverage.totalEstimate');
      if (!r.healing.direct.ammo) return t('coverage.healingEstimate');
    }
    return '';
  });
  const baseline = Math.max(0, builds.findIndex(build => build.id === baselineId));
  const series = builds.map((b, i) => ({
    b,
    result: results[i],
    selected: probe === target[axis] ? targetValues[i] : measure(b, { ...target, [axis]: probe }, metric),
    burst: view === 'timeline' ? targetBursts[i] : null,
    ys: curves[i] ?? [],
  }));
  const lastTime = Math.max(
    1,
    ...series.map(({ burst }) => (burst?.seconds == null ? 0 : burst.seconds + (burst.repeat ?? 0))),
  );
  const legendValue = (row: (typeof series)[number]) => {
    if (view !== 'timeline') return metricValue(words, row.selected, metric, row.result);
    const r = row.burst;
    if (!r?.amount) return t('legend.noBuildup');
    if (r.seconds == null)
      return r.count ? t('legend.timingUnknown', { count: model(`burst.count.${r.unit}`, { count: fmt(r.count) }) }) : t('legend.noBurst');
    return [
      t('legend.first', { time: fmt(r.seconds) }),
      r.repeat == null ? t('legend.secondUnknown') : t('legend.second', { time: fmt(r.seconds + r.repeat) }),
    ].join(' · ');
  };
  const highest = Math.max(1, ...series.flatMap((s) => [s.selected ?? 0, ...s.ys.map((y) => y ?? 0)]));
  const unit = 10 ** Math.floor(Math.log10(highest));
  const fullMax = (Math.ceil((highest / unit) * 2) * unit) / 2;
  const zoomOptions = [
    { value: 'full', label: t('zoom.full') },
    ...(timing ? [15, 30, 60].map((n) => ({ value: 's' + n, label: t('zoom.window', { seconds: n }) })) : []),
    ...[2, 4, 8, 16].map((n) => ({ value: 'x' + n, label: t('zoom.times', { factor: n }) })),
  ];
  const span = zoom.startsWith('s')
    ? Math.min(fullMax, Number(zoom.slice(1)))
    : zoom.startsWith('x')
      ? fullMax / Number(zoom.slice(1))
      : fullMax;
  const values = series.flatMap((row) => (row.selected === null ? [] : [row.selected]));
  const low = Math.min(...values),
    high = Math.max(...values);
  const focus = high - low <= span ? (low + high) / 2 : (series[baseline]?.selected ?? values[0]);
  const min = values.length ? Math.max(0, Math.min(fullMax - span, focus - span / 2)) : 0;
  const max = min + span;
  const panel = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (!panel.current) return;
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 520));
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);
  const chartWidth = compact ? 400 : 700;
  const right = chartWidth - 30;
  const plotWidth = right - 62;
  const X = (x: number) => 62 + (x / range) * plotWidth,
    Y = (y: number) => 218 - ((y - min) / span) * 180;
  const chart = useRef<SVGSVGElement>(null);
  const [fixedDuration, setFixedDuration] = useState(45);
  const [fightDuration, setFightDuration] = useState(120);
  const [fightMode, setFightMode] = useState('fixed');
  const [phaseTiming, setPhaseTiming] = useState('auto');
  const [firstPhaseEnds, setFirstPhaseEnds] = useState(20);
  const [preferredNextForm, setNextForm] = useState<string>();
  const [preferredHpBuild, setHpBuild] = useState<number>();
  const [activationTime, setActivationTime] = useState(5);
  const [triggerTime, setTriggerTime] = useState(5);
  const [repeatSkills, setRepeatSkills] = useState(false);
  const [hitIntervalInput, setHitIntervalInput] = useState('');
  const [inspectedTime, setInspectedTime] = useState(5);
  const selectedForm = damageEnemy?.forms?.find(form => form.id === damageEnemy.selectedForm);
  const alternateForms = damageEnemy?.forms?.filter(form => form.id !== selectedForm?.id) ?? [];
  const nextForm = alternateForms.find(form => form.id === preferredNextForm) ?? alternateForms[0];
  const canChangeForm = !damageEnemy?.fight && !!selectedForm && !!nextForm;
  const manualFormChange = showingDamageTime && fightMode === 'form-change' && canChangeForm;
  const fullFight = useMemo<EnemyFightPhase[] | undefined>(() => {
    if (!showingDamageTime) return undefined;
    if (manualFormChange && selectedForm) return [{ ...selectedForm, ends: { duration: firstPhaseEnds } }, nextForm];
    return fightMode === 'full' ? damageEnemy?.fight : undefined;
  }, [showingDamageTime, manualFormChange, selectedForm, nextForm, firstPhaseEnds, fightMode, damageEnemy?.fight]);
  const manual = fullFight && (manualFormChange || phaseTiming === 'manual') ? firstPhaseEnds : undefined;
  const wait = fullFight?.reduce((sum, phase) => sum + (phase.ends && 'duration' in phase.ends ? phase.ends.duration : 0), 0) ?? 0;
  const minimumLength = manual === undefined ? 0 : manual + wait + 15;
  const lengthOptions = showingDamageTime && damageEnemy
    ? [...timelineLengths, 180, 240, 300, 600, 1200].filter(length => length >= minimumLength)
    : timelineLengths;
  const duration = fullFight ? Math.max(lengthOptions[0], fightDuration) : fixedDuration;
  const activation = Math.min(duration - 1, activationTime);
  const trigger = Math.min(duration - 1, triggerTime);
  const time = Math.min(duration, inspectedTime);
  const fixedModels = useMemo(() => showingDamageTime ? timelineModels : [], [showingDamageTime, timelineModels]);
  const canRepeat = fixedModels.some(model => model?.recovery);
  const hasReactions = fixedModels.some(model => model?.ramp?.reactive);
  const showHitInterval = hasReactions || repeatSkills && fixedModels.some(model => model?.recovery?.kind === 'hit');
  const hitInterval = hitIntervalInput === '' ? enemyAttackInterval ?? 0
    : Math.min(120, Math.max(0, Number(hitIntervalInput)));
  const hpCandidates = builds.filter((_, i) => fixedModels[i]);
  const hpBuild = hpCandidates.find(b => b.id === preferredHpBuild)
    ?? hpCandidates.find(b => b.id === baselineId) ?? hpCandidates[0];
  const hpIndex = builds.indexOf(hpBuild);
  const maxHp = damageEnemy?.hp;
  const hpActivation = fixedModels[hpIndex]?.ramp?.manualTrigger ? trigger : activation;
  const hpRun = useMemo(() => maxHp && hpBuild
    ? simulateEnemyHp({ build: hpBuild, target, maxHp, fight: fullFight, activation: hpActivation, duration, manual,
      repeat: repeatSkills, hitInterval })
    : null, [maxHp, hpBuild, target, fullFight, hpActivation, duration, manual, repeatSkills, hitInterval]);
  const phases = hpRun?.phases ?? [];
  const inspectedPhase = phases.filter(phase => phase.start <= time).at(-1);
  const namedPhases = phases.filter((phase, i) => phase.name && phase.name !== phases[i - 1]?.name);
  const phaseSummary = fullFight && namedPhases.length > 1 ? namedPhases.map((phase, index) => {
    const next = namedPhases[index + 1];
    return next ? t('phase.span', { name: phase.name, start: fmt(phase.start), end: fmt(next.start) })
      : t('phase.from', { name: phase.name, start: fmt(phase.start) });
  }).join(' · ') : undefined;
  const damageResumes = phases.find((phase, index) => phase.state === 'active' && phases[index - 1]?.state === 'invulnerable')?.start;
  const phaseDescription = fullFight && inspectedPhase && [
    inspectedPhase.defeated ? t('phase.depleted') : inspectedPhase.name,
    ...(inspectedPhase.name === 'Revival' || inspectedPhase.state === 'depleted' ? [] : [
      t('compare.def', { value: fmt(inspectedPhase.target.def) }),
      t('compare.res', { value: fmt(inspectedPhase.target.res) }),
    ]),
    ...(inspectedPhase.state === 'invulnerable' ? [t('compare.invulnerable')] : []),
  ].join(' · ');
  const damageTargetName = fullFight ? t(manualFormChange ? 'compare.fight.formChange' : 'compare.fight.full', { name: damageEnemy!.name }) : targetName;
  const hpStatus = hpRun ? t('compare.enemyHp', { hp: fmt(hpAt(hpRun.points, time)), max: fmt(hpRun.maxHp) }) : undefined;
  const hpSource = hpIndex >= 0 ? t('compare.numbered', { number: hpIndex + 1, name: names[hpIndex] }) : undefined;
  const damageModels = useMemo(() => hpRun ? builds.map(b => fullFightDamageTimeline(b, hpRun.phases, hpRun))
    : fixedModels.map(model => model?.ramp?.reactive ? { ...model, hitInterval } : model),
    [builds, fixedModels, hpRun, hitInterval]);
  const damageSchedules = useMemo(() => damageModels.map((timeline, i) => {
    if (i === hpIndex && hpRun) return hpRun.casts;
    return timeline ? damageCasts(timeline, timeline.ramp?.manualTrigger ? trigger : activation, duration, repeatSkills, hitInterval) : [];
  }), [damageModels, hpIndex, hpRun, activation, trigger, duration, repeatSkills, hitInterval]);
  const stackTraces = useMemo(() => damageModels.map((timeline, i) =>
    timeline ? timelineSteps(timeline, damageSchedules[i], duration) : undefined), [damageModels, damageSchedules, duration]);
  const damageRows = damageModels.map((timeline, i) => {
    const casts = damageSchedules[i];
    const steps = stackTraces[i];
    const sample = timeline && damageAtTime(timeline, time, casts, steps);
    const chanting = builds[i].operator === 'marcil' && builds[i].skill <= 2 && sample?.skillActive
      && timeline?.ramp?.delay && time < casts[0].start + timeline.ramp.delay;
    let phase = t('row.unavailable');
    if (timeline && sample) {
      phase = sample.invulnerable ? t('row.invulnerable') : sample.depleted ? t('row.depleted')
        : sample.wounded ? t('row.wounded', { time: fmt(sample.woundEnd!) })
        : sample.waiting ? t('row.waitHp')
        : chanting ? t('row.chanting')
        : timeline.ramp?.manualTrigger ? t('row.triggerTime', { time: fmt(trigger) })
        : sample.packetDamage && !sample.skillActive ? t('row.impact')
        : sample.retreated ? t('row.retreated') : sample.paused ? t('row.paused') : sample.finishDamage ? t('row.finisher')
        : sample.reacting || sample.reactionDamage ? t('row.retaliation')
        : sample.progress?.reload && !sample.openingDamage ? t('row.reload')
        : (sample.openingDamage && timeline.opening && word(timeline.opening.label)) || t(
        sample.skillActive ? 'row.skillActive' : sample.retreated ? 'row.retreated'
          : timeline.attackDps > 0 ? 'row.normalAttacks' : 'row.skillInactive'
      );
    }
    const value = sample ? t('row.value', { dps: fmt(sample.dps), phase }) : phase;
    const dps = sample ? t('amount.dps', { value: fmt(sample.dps) }) : '—';
    let count = '';
    let cadence = '';
    if (timeline && sample?.penetration && !sample.depleted) {
      const { stacks, cap, ignore } = sample.penetration;
      count = t('row.penetration', { stacks, cap, ignore });
      const interval = sample.skillActive ? results[i].attackInterval : timeline.attackInterval;
      if (interval > 0) cadence = t('row.interval', { time: fmt(interval) });
    }
    const live = sample?.progress && !sample.depleted ? sample.progress : undefined;
    let progress = '';
    if (live) {
      const { stacks, cap, interval, ignore } = live;
      const id = builds[i].operator;
      count = !cap ? '' : id === 'closur' ? t('editor.targets') + ' ' + stacks + '/' + cap
        : id === 'kroos2' ? word(say('packet.hits')) + ' ' + stacks + '/' + cap
        : id === 'phatom' ? word(say('scenario.charges')) + ' ' + stacks + '/' + cap
        : id === 'yato2' ? word(say('packet.swings')) + ' ' + (stacks + 1) + '/' + cap
        : builds[i].character.subclass === 'Mech-Accord Caster' ? word(say('scenario.lock')) + ' ' + stacks + '/' + cap
        : ignore !== undefined ? t('row.penetration', { stacks, cap, ignore: fmt(ignore) + '%' })
        : t('row.stacks', { stacks, cap });
      if (id === 'gnosis') {
        count = builds[i].gnosisStatus === 'immune' ? t('editor.gnosis.immune')
          : stacks === 2 ? t('editor.gnosis.frozen') : stacks === 1 ? t('row.cold') : '';
      }
      if (live.chargeTime !== undefined && timeline?.ramp?.idleCharge)
        count = t('row.charge', { value: live.chargeTime, max: timeline.ramp.idleCharge.duration });
      if (live.selfHp !== undefined && live.selfMax)
        count = [t('unit.hp', { value: fmt(100 * live.selfHp / live.selfMax) + '%' }), count].filter(Boolean).join(' · ');
      if (timeline?.ramp?.summon) count = [t('row.summon'), count].filter(Boolean).join(' · ');
      if (timeline?.ramp?.reactive && hitInterval) {
        const condition = id === 'judge' ? t('row.barrier') : id === 'pianst' ? t('row.arts')
          : id === 'jaksel' ? t('row.dodge') : '';
        count = [condition, count].filter(Boolean).join(' · ');
      }
      const capacity = live.ammoCap;
      if (id !== 'marcil' && capacity && live.ammo !== undefined && (sample?.skillActive || timeline?.ramp?.persistent)) {
        const ammo = t('coverage.ammo', { count: live.ammo + '/' + capacity });
        count = [ammo, count].filter(Boolean).join(' · ');
      }
      if (interval > 0 && !sample?.finishDamage) cadence = t('row.interval', { time: fmt(interval) });
      progress = [count, cadence].filter(Boolean).join(' · ');
    } else if (timeline?.ramp && !sample?.paused && !sample?.finishDamage && !sample?.depleted && !sample?.retreated && !sample?.invulnerable && timeline.attackInterval > 0) {
      cadence = t('row.interval', { time: fmt(timeline.attackInterval) });
    }
    if (timeline?.ramp?.summon && !live) {
      count = t('row.summon');
      progress = count;
    }
    if (sample?.wounded || sample?.waiting || chanting || timeline && !sample?.skillActive && !timeline.attackDps && !sample?.dps && !live?.reload) {
      cadence = '';
      progress = count;
    }
    const details = [];
    const schedule = timeline?.ramp;
    if (encounterNotes[i]) details.push(encounterNotes[i]);
    if (schedule?.wound) {
      if (builds[i].operator === 'saga' && builds[i].skill === 1) details.push(t('row.dpOnly'));
      details.push(t('row.woundRule'));
      if (schedule.wound.execute) details.push(t('row.execute'));
      else if (schedule.wound.aimed) details.push(t('row.hpGate'));
      else if (builds[i].skill >= 2) details.push(t(schedule.wound.delayed ? 'row.juExtra' : 'row.lowExtra'));
      const hit = steps?.findLast(step => step.packetDamage && step.time <= time);
      if (hit) details.push(t('row.opening', { label: t('row.impact'), time: fmt(hit.time), amount: fmt(hit.packetDamage!) }));
    } else if (schedule?.trackHp && !encounterNotes[i]) details.push(t('row.hpGate'));
    if (schedule?.indigo) details.push(t(schedule.indigo.field?.forced ? 'row.boundField' : 'row.indigo'));
    if (schedule && builds[i].operator === 'marcil' && builds[i].skill <= 2)
      details.push(t(builds[i].skill === 1 ? 'row.mana' : 'row.upgrade'));
    if (schedule?.self) details.push(t(builds[i].operator === 'surtr' ? 'row.soloDrain' : 'row.self'));
    if (schedule?.manualTrigger) {
      cadence = count = progress = '';
      details.push(t('row.singleEvent'));
    } else if (schedule && builds[i].character.subclass === 'Merchant') details.push(t('row.dp'));
    if (schedule && builds[i].operator !== 'surtr') {
      // Reuse the source's localized assumptions, excluding static-only
      // totals and stack hints that would contradict the live chart.
      const notes = results[i].note.filter(note => 'key' in note && (
        note.key.startsWith('note.actor.') || !encounterNotes[i] && note.key.startsWith('note.packet.') || schedule.manualTrigger
      ) && !(schedule.indigo && note.key === 'note.packet.unstored') && !['note.packet.fullEnemy', 'timing.trigger', 'note.packet.active', 'note.packet.opening'].includes(note.key));
      if (notes.length) details.push(word(notes));
    }
    const repeats = repeatSkills && !!timeline?.recovery;
    if (repeats) {
      const { cost, initial, kind, rate, notes } = timeline.recovery!;
      const next = casts.find(cast => cast.start > time);
      details.push(t('row.casts', { count: casts.length, initial: fmt(initial), cost: fmt(cost) }));
      if (next) details.push(t('row.nextCast', { time: fmt(next.start) }));
      if (kind === 'attack') details.push(t('row.offensive', { interval: fmt(timeline.attackInterval) }));
      if (kind === 'hit') details.push(t('row.defensive'));
      if (rate !== undefined) details.push(word(rate ? say('sp.rate', { rate: fmt(rate) }) : say('sp.stopped')));
      if (notes) details.push(word(notes));
      if (!casts.length && kind === 'time') {
        const first = damageCasts(timeline, activation, Math.max(activation, duration) + 600, true, hitInterval)[0];
        details.push(first ? t('row.firstCast', { time: fmt(first.start) }) : word(say('sp.notReady')));
      }
    } else if (canRepeat && repeatSkills && casts.length && !schedule?.manualTrigger) {
      details.push(t('row.oneActivation'));
    }
    const cast = casts.findLast(cast => cast.start <= time) ?? casts[0];
    if (timeline?.skill && cast) {
      const { dps } = timeline.skill;
      const length = cast.end - cast.start;
      const label = steps ? t('compare.skillTiming') : fullFight ? t('row.skillActive') : t('row.skillDps', { dps: fmt(dps) });
      details.push(Number.isFinite(length)
        ? t('row.skillWindow', { label, start: fmt(cast.start), end: fmt(cast.end), length: fmt(length) })
        : schedule?.bombardment ? t('row.ammoEnd', { start: fmt(cast.start) })
        : t('row.skillUntilEnd', { label, start: fmt(cast.start) }));
      const pause = timeline.ramp?.downtime;
      if (pause && Number.isFinite(pause)) details.push(t('row.skillWindow', {
        label: t('row.paused'), start: fmt(cast.end), end: fmt(cast.end + pause), length: fmt(pause),
      }));
      if (timeline.ramp?.ammoCap && timeline.ramp.maxAttacks) details.push(t('row.spending'));
      if (timeline.ramp?.finishDamage || timeline.ramp?.closingDamage) {
        const at = timeline.ramp.finishOffset === undefined ? cast.end : cast.start + timeline.ramp.finishOffset;
        const amount = steps?.find(s => s.finishDamage && Math.abs(s.time - at) < 1e-7)?.finishDamage;
        if (amount) details.push(t('row.opening', { label: t('row.finisher'), time: fmt(at), amount: fmt(amount) }));
      }
    }
    if (schedule?.castPackets?.length && cast) {
      const start = cast.start;
      const impacts = steps?.filter(step => step.packetDamage && step.time >= start &&
        step.time <= start + schedule.castPackets!.at(-1)!.offset + 1e-8) ?? [];
      if (schedule.castPackets.length === 1 && schedule.castPackets[0].offset === 0) {
        const label = timeline?.opening ? word(timeline.opening.label) : t('row.impact');
        const blocked = !impacts.length && damageAtTime(timeline!, start, casts, steps).invulnerable;
        details.push(t(blocked ? 'row.opening.blocked' : 'row.opening',
          { label, time: fmt(start), amount: fmt(impacts[0]?.packetDamage ?? 0) }));
      } else if (impacts.length) {
        const hit = impacts.findLast(step => step.time <= time) ?? impacts[0];
        details.push(t('row.opening', { label: t('row.impact'), time: fmt(hit.time), amount: fmt(hit.packetDamage!) }));
      }
    } else if (timeline?.opening && cast && !schedule?.wound) {
      const opening = damageAtTime(timeline, cast.start, casts, steps);
      const result = results[i];
      const multiple = result.targetCount > 1 || result.openingTargets > 1;
      const amount = i === hpIndex && !multiple ? hpRun?.openingHits.get(cast.start) ?? opening.openingDamage : opening.openingDamage;
      const blocked = amount === 0 && opening.invulnerable;
      details.push(t(blocked ? 'row.opening.blocked' : 'row.opening', { label: word(timeline.opening.label), time: fmt(cast.start), amount: fmt(amount) }));
    }
    if (!fullFight && !steps && timeline?.attackDps && (timeline.skill || timeline.opening)) {
      details.push(t('row.attackDps', { dps: fmt(timeline.attackDps) }));
    }
    if (schedule && !encounterNotes[i] && !schedule.manualTrigger && !schedule.wound && !schedule.indigo && !schedule.trackHp && results[i].coverage === 'partial') details.push(t('row.scope'));
    const exportBuild = sample?.penetration ? { ...builds[i], penetrationStacks: sample.penetration.stacks } : builds[i];
    return { id: builds[i].id, color: color(i), timeline, casts, steps, value, exportBuild, progress,
      dps, phase, count, cadence, timing: details, details: [progress || count, ...details].filter(Boolean) };
  });
  const inspectedRow = damageRows[hpIndex];
  const hasDamageTimeline = damageRows.some(row => row.timeline);
  const hasPenetration = damageModels.some(m => m?.penetration);
  const hasRamp = damageModels.some(m => m?.ramp);
  const hasStackRamp = damageModels.some((m, i) => m?.ramp?.cap && builds[i].operator !== 'gnosis' && !m.ramp.ammoCap);
  const hasOpening = damageRows.some(row => row.timeline?.opening);
  const hasTimeRecovery = fixedModels.some(model => model?.recovery?.kind === 'time');
  const hasEventRecovery = fixedModels.some(model => model?.recovery && model.recovery.kind !== 'time');
  const showTrigger = damageModels.some(timeline => timeline?.ramp?.manualTrigger);
  const showCastInput = damageRows.some(({ timeline }) => (timeline?.skill || timeline?.opening)
    && !timeline?.deploymentSkill && !timeline?.ramp?.manualTrigger && (!repeatSkills || !timeline?.recovery?.automatic));
  const [saving, setSaving] = useState<ImageView | null>(null);
  const [preview, setPreview] = useState<{ view: ImageView; blob: Blob } | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  useEffect(() => {
    if (!preview) return;
    const url = URL.createObjectURL(preview.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);
  const [exportError, setExportError] = useState('');
  async function save(imageView: ImageView) {
    if (!chart.current || saving || !builds.length) return;
    setSaving(imageView);
    setExportError('');
    try {
      const blob = await renderComparisonImage({
        view: imageView,
        svg: chart.current,
        target: inspectedPhase?.target ?? target,
        targetName: showingDamageTime ? damageTargetName : scenarioName,
        targetNote: [phaseSummary, damageResumes === undefined ? undefined : t('compare.damageResumes', { time: fmt(damageResumes) }),
          phaseDescription, hpStatus && `${hpStatus} · ${hpSource}`, !fullFight && !showingHealing && targetNote]
          .filter(Boolean).join(' · '),
        healingAllies: showingHealing ? allies : undefined,
        metric: showingDamageTime ? t('compare.imageMetric.timeline') : view === 'timeline' ? t('view.timeline') : metrics[metric],
        probe: showingDamageTime ? t('unit.seconds', { value: fmt(time) }) : view === 'curve'
          ? t('compare.probe.axis', { axis: axisLabel(axis), value: fmt(probe) }) : t('compare.probe.target'),
        format: model,
        timeline: showingHealing || showingDamageTime ? null : timelineRef.current,
        series: series.map((row, index) => ({
          build: damageRows[index]?.exportBuild ?? row.b,
          colorToken: colorToken(index),
          value: damageRows[index]?.value ?? legendValue(row),
          details: damageRows[index]?.details.filter(detail => detail !== damageRows[index].progress),
          live: !!damageRows[index]?.timeline?.ramp,
          model: damageRows[index]?.timeline?.ramp
            ? [t(`coverage.${row.result.coverage}`), damageRows[index].progress].filter(Boolean).join(' · ')
            : [t(`coverage.${row.result.coverage}`), activeWindow(row.b, row.result, words, showingHealing), totalNotes[index],
            word(row.result.note) || (row.result.coverage === 'partial' && t('coverage.limits'))].filter(Boolean).join(' · '),
        })),
      });
      setPreview({ view: imageView, blob });
    } catch {
      setExportError(t('compare.exportError'));
    } finally {
      setSaving(null);
    }
  }
  return (
    <section id="damage-comparison" tabIndex={-1} ref={panel} className={css.panel}>
      <div className={css.heading}>
        <div className={css.chartHeading}>
          <h2 className="section-title">{t(showingHealing ? 'compare.healing' : 'compare.damage')}</h2>
          <InfoPopover label={t('compare.howToRead')}>
            <p>{t(showingDamageTime ? 'compare.help.timeline'
              : view === 'timeline' ? 'compare.help.burst'
              : timing ? 'compare.help.timing'
              : showingHealing ? 'compare.help.healing'
              : isPerSource(metric) ? 'compare.help.perSource'
              : 'compare.help.dps')}</p>
            {(view === 'timeline' || timing) && builds.some(b => b.operator === 'cello' && b.skill === 1) &&
              <p>{t('compare.help.cello')}</p>}
            {hasDamageTimeline && (
              <p>
                {[
                  hasPenetration && t('compare.note.penetration'),
                  canRepeat && repeatSkills ? t('compare.note.charges') : !hasPenetration && !hasRamp && t('compare.note.oneActivation'),
                  repeatSkills && hasTimeRecovery && t('compare.note.auto'),
                  repeatSkills && hasEventRecovery && hpRun && t('compare.note.paused'),
                  hasOpening && t(hpRun ? 'compare.note.spikesHp' : 'compare.note.spikes'),
                  hpRun && results.some(result => result.targetCount > 1 || result.openingTargets > 1) && t('compare.note.totals'),
                  hpRun && hpCandidates.length > 1 && t('compare.note.hpSource'),
                ].filter(Boolean).join(' ')}
              </p>
            )}
          </InfoPopover>
        </div>
        {views.length > 1 && <SegmentedControl
          label={t('compare.chartView')}
          options={views}
          value={view}
          onChange={setView}
        />}
      </div>
      {!showingHealing && !timelineModels.some(Boolean) && results.some(usesEnemyTarget) && (
        <details className={css.timelineHelp}>
          <summary>{t('row.unavailable')}</summary>
          <small>{t('compare.timelineSupport')}</small>
        </details>
      )}
      {showingDamageTime ? (
        <>
          {hasDamageTimeline && (
            <>
              <div className={css.heading}>
                <div className={css.controls}>
                  {(damageEnemy?.fight || canChangeForm) && <Pick label={t(damageEnemy?.fight?.[0].name === 'Marching' ? 'compare.fight.patriot' : 'compare.fight.enemy')}
                    value={fullFight ? fightMode : 'fixed'}
                    options={[{ value: 'fixed', label: t('compare.fight.fixed') }, damageEnemy?.fight
                      ? { value: 'full', label: t('compare.fight.fullOption') } : { value: 'form-change', label: t('compare.fight.manual') }]}
                    change={setFightMode} />}
                  {fullFight && !manualFormChange && <Pick label={t('compare.phaseTiming')} value={phaseTiming}
                    options={(['auto', 'manual'] as const).map(value => ({ value, label: t(`compare.phaseTiming.${value}`) }))}
                    change={setPhaseTiming} />}
                  {manualFormChange && <Pick label={t('compare.nextForm')} value={nextForm.id}
                    options={alternateForms.map(form => ({ value: form.id, label: form.name }))}
                    change={setNextForm} />}
                  {manual !== undefined && (
                    <label className={css.field}>
                      {t(fullFight?.[0].name === 'Marching' ? 'survival.marchingEnds'
                        : manualFormChange ? 'compare.formChangesAt' : 'compare.firstPhaseEnds')}
                      <input type="number" min={0} max={120} step={0.1} value={firstPhaseEnds}
                        onChange={event => {
                          const value = event.currentTarget.valueAsNumber;
                          setFirstPhaseEnds(Number.isFinite(value) ? Math.min(120, Math.max(0, Math.round(value * 10) / 10)) : 0);
                        }} />
                    </label>
                  )}
                  {hpRun && hpCandidates.length > 1 && <Pick label={t('compare.hpSource')} value={hpBuild.id}
                    options={hpCandidates.map(b => {
                      const index = builds.indexOf(b);
                      return { value: String(b.id), label: t('compare.numbered', { number: index + 1, name: names[index] }) };
                    })} change={value => setHpBuild(Number(value))} />}
                  <Pick label={t('compare.chartLength')} value={duration} options={lengthOptions.map(s => ({
                    value: String(s), label: t('unit.seconds', { value: s }),
                  }))} change={value => (fullFight ? setFightDuration : setFixedDuration)(Number(value))} />
                  {canRepeat && <Pick label={t('compare.skillTiming')} value={repeatSkills ? 'repeat' : 'once'}
                    options={(['once', 'repeat'] as const).map(value => ({ value, label: t(`compare.skillTiming.${value}`) }))} change={value => setRepeatSkills(value === 'repeat')} />}
                  {showCastInput && (
                    <label className={css.field}>
                      {t(canRepeat && repeatSkills ? 'compare.earliestCast' : 'compare.activateAt')}
                      <input type="number" min={0} max={duration - 1} value={activation}
                        onChange={event => {
                          const value = event.currentTarget.valueAsNumber;
                          const next = Number.isFinite(value) ? Math.max(0, Math.min(duration - 1, Math.round(value))) : 0;
                          setActivationTime(next);
                          setInspectedTime(next);
                        }} />
                    </label>
                  )}
                  {showTrigger && (
                    <label className={css.field}>
                      {t('compare.triggerAt')}
                      <input type="number" min={0} max={duration - 1} value={trigger}
                        onChange={event => {
                          const value = event.currentTarget.valueAsNumber;
                          const next = Number.isFinite(value) ? Math.max(0, Math.min(duration - 1, Math.round(value))) : 0;
                          setTriggerTime(next);
                          setInspectedTime(next);
                        }} />
                    </label>
                  )}
                  {showHitInterval && (
                    <label className={css.field}>
                      {t('compare.hitInterval')}
                      <input type="number" min={0} max={120} step="any" aria-describedby="timeline-hit-interval"
                        value={hitIntervalInput} placeholder={fmt(enemyAttackInterval ?? 0)}
                        onChange={event => setHitIntervalInput(event.currentTarget.value)} />
                    </label>
                  )}
                </div>
              </div>
              {showHitInterval && <small id="timeline-hit-interval">
                {hitInterval > 0
                  ? t(hitIntervalInput === '' && enemyAttackInterval ? 'compare.hitEvery.enemy' : 'compare.hitEvery',
                    { interval: fmt(Math.max(1, frame(hitInterval)) / framesPerSecond) })
                  : t(hasReactions ? 'compare.noCounters' : 'compare.hitEvery.none')}
              </small>}
              {fullFight && <small aria-label={t('compare.phaseTimes')}>
                {[
                  phaseSummary ?? t('compare.continues', { name: fullFight[0].name, time: fmt(duration) }),
                  damageResumes !== undefined && t('compare.damageResumes', { time: fmt(damageResumes) }),
                ].filter(Boolean).join(' · ')}
              </small>}
              <DamageTimelinePlot rows={damageRows} duration={duration}
                reading={[hpSource, inspectedRow?.value, inspectedRow?.count].filter(Boolean).join(', ')}
                time={time} inspect={setInspectedTime} width={chartWidth} chart={chart} phases={phases} hp={hpRun} />
            </>
          )}
          <div className={css.timelineResults} role="group" aria-label={t('compare.timelineResults')}>
            <small>{[damageTargetName, hasDamageTimeline && t('unit.seconds', { value: fmt(time) })].filter(Boolean).join(' · ')}</small>
            {phaseDescription && <small>{phaseDescription}</small>}
            {hpStatus && <small>{hpStatus} · {hpSource}</small>}
            {damageRows.map((row, i) => {
              const operator = profile(builds[i]);
              const { coverage } = results[i];
              const label = t(`coverage.${coverage}`);
              return (
                <details key={row.id} className={css.timelineEntry}>
                  <summary>
                    <span className={css.timelinePortrait} style={{ borderColor: row.color, borderStyle: i % 2 ? 'dashed' : 'solid' }}>
                      <ContentImg src={operator.icon ?? getOperatorIconPath(operator)} width={40} height={40} alt=""
                        onError={event => { event.currentTarget.hidden = true; }} />
                    </span>
                    <span className={css.timelineName}>
                      {t('compare.numbered', { number: i + 1, name: names[i] })}
                      <small>{row.phase}</small>
                    </span>
                    {(row.count || row.cadence) && (
                      <span className={css.timelineState}>
                        {row.count}
                        {row.cadence && <small>{row.cadence}</small>}
                      </span>
                    )}
                    <span className={css.timelineRate}>
                      <strong>{row.dps}</strong>
                      {coverage !== 'reviewed' && <small data-coverage={coverage}>{label}</small>}
                    </span>
                    <ChevronGlyph />
                  </summary>
                  <div className={css.timelineNotes}>
                    {coverage === 'reviewed' && <small data-coverage={coverage}>{label}</small>}
                    {row.timing.map(detail => <small key={detail}>{detail}</small>)}
                    {coverage === 'partial' && !row.timeline?.ramp && <small>{t('coverage.limits')}</small>}
                    {coverage === 'unmodeled' && <small>{t('coverage.unsupported')}</small>}
                    {coverage === 'custom' && <small>{t('compare.timelineSupport')}</small>}
                  </div>
                </details>
              );
            })}
          </div>
          {hasStackRamp && <small>{t('compare.note.ramp')}</small>}
          {damageRows.some(row => !row.timeline) && (
            <small>{t('compare.timelineSupport')}</small>
          )}
        </>
      ) : <>
      {(showingHealing || (view === 'curve' && axes.length > 1) || (setup.metrics.length > 1 && (view !== 'timeline' || setup.metrics.some(isHealingMetric)))) && (
        <div className={css.heading}>
          <div className={css.controls}>
            {setup.metrics.length > 1 && <Pick
              label={t('compare.measure')}
              value={chosenMetric && setup.metrics.includes(chosenMetric) ? chosenMetric : 'auto'}
              options={[
                { value: 'auto', label: t('compare.auto', { label: metrics[defaultMetric] }) },
                ...setup.metrics.map(value => ({ value, label: metrics[value] })),
              ]}
              change={v => {
                setMetric(v === 'auto' ? undefined : v as Metric);
                if (view === 'timeline') setView('curve');
              }}
            />}
            {showingHealing && <label className={css.field}>{t('compare.allies')}
              <NumberInput className="number-input" min={1} max={maxHealingAllies} step={1} value={allies}
                onChange={event => setAllies(Math.max(1, Math.min(maxHealingAllies, Math.round(event.target.valueAsNumber))))} />
            </label>}
            {view === 'curve' && axes.length > 1 && (
              <Pick
                label={t('compare.vary')}
                value={manualAxis ?? 'auto'}
                options={[
                  { value: 'auto', label: t('compare.auto', { label: axisLabel(defaultAxis) }) },
                  ...axes.map(value => ({ value, label: axisLabel(value) })),
                ]}
                change={v => setAxis(v === 'auto' ? undefined : v as DefenseAxis)}
              />
            )}
          </div>
        </div>
      )}
      <div className={css.readings} role="group" aria-label={t('compare.targetResults')}>
        <small>{[scenarioName, metrics[targetMetric], ...(!showingHealing ? axes.map(key =>
          `${fmt(target[key])} ${axisLabel(key)}`) : [])].join(' · ')}</small>
        {series.map(({ b, result }, i) => (
          <div key={b.id} className={css.reading}>
            <div className={css.resultLine}>
              <ContentImg src={profile(b).icon ?? getOperatorIconPath(profile(b))} width={48} height={48} alt=""
                onError={event => { event.currentTarget.hidden = true; }} />
              <div>
                <div className={css.resultName}>
                  <i style={{ borderColor: color(i), borderStyle: i % 2 ? 'dashed' : 'solid' }} />
                  {t('compare.numbered', { number: i + 1, name: names[i] })}
                </div>
                <small>
                  <span data-coverage={result.coverage}>{t(`coverage.${result.coverage}`)}</span>
                  {[activeWindow(b, result, words, showingHealing),
                    !showingHealing && usesEnemyTarget(result) && (b.targetCount ?? 1) === 1 && t('coverage.targets', { count: result.targetCount }),
                    procCaption(result, words, allies),
                    word(buildConditions(b), ' · ')].filter(item => item && !names[i].includes(String(item))).map(item => ' · ' + item)}
                </small>
              </div>
              <div className={css.answer}>
                <strong>{targetValues[i] === null
                  ? t(result.friendlyFire && !result.damage ? 'friendly.only' : 'compare.unavailable')
                  : metricValue(words, targetValues[i], targetMetric, result)}</strong>
                {series.length > 1 && i === baseline && <small>{t('compare.baseline')}</small>}
                {i !== baseline && targetValues[i] !== null && targetValues[baseline] !== null
                  && (!isPerSource(targetMetric) || inEnglish(damageBasis(result)) === inEnglish(damageBasis(results[baseline]))) && (
                  <small>{targetDelta(words, targetValues[i], targetValues[baseline], targetMetric, baseline + 1)}</small>
                )}
              </div>
            </div>
            <ResultNotes result={result} estimate={totalNotes[i]} showMath={result.available && result.damage > 0 &&
              (targetMetric === 'dps' || targetMetric === 'damage' || targetMetric === 'damagePerHit' || targetMetric === 'totalSkillDamage')} />
          </div>
        ))}
      </div>
      {view === 'curve' ? (
        <div
          className={css.curveFrame}
          style={
            {
              maxWidth: (295 * chartWidth) / 261,
              '--axis-left': (62 / chartWidth) * 100 + '%',
              '--axis-right': ((chartWidth - right) / chartWidth) * 100 + '%',
            } as CSSProperties
          }
        >
          <svg
            ref={chart}
            className={css.plot}
            viewBox={`0 0 ${chartWidth} 261`}
            role="img"
            aria-label={t('compare.curve.aria', { metric: metrics[metric], axis: axisLabel(axis), min: fmt(min), max: fmt(max) })}
            onPointerDown={(e) => {
              const q = e.currentTarget.createSVGPoint();
              q.x = e.clientX;
              q.y = e.clientY;
              const matrix = e.currentTarget.getScreenCTM();
              if (!matrix) return;
              const pos = q.matrixTransform(matrix.inverse());
              inspect(Math.max(0, Math.min(range, Math.round(((pos.x - 62) * range) / plotWidth))));
            }}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x="57" y="38" width={plotWidth + 10} height="185" />
              </clipPath>
            </defs>
            {span < fullMax && (
              <text x={right} y="35" textAnchor="end">
                {t(timing ? 'compare.showing.seconds' : 'compare.showing', { min: fmt(min), max: fmt(max) })}
              </text>
            )}
            <text x="62" y="19">
              {metrics[metric]}
            </text>
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <line x1="62" x2={right} y1={Y(min + (span * i) / 4)} y2={Y(min + (span * i) / 4)} />
                <text x="53" textAnchor="end" y={Y(min + (span * i) / 4) + 4}>
                  {fmt(min + (span * i) / 4)}
                </text>
              </g>
            ))}
            {[0, 1, 2, 3, 4].map((i) => (
              <text key={i} x={X((i * range) / 4)} y="237" textAnchor="middle">
                {fmt((i * range) / 4)}
              </text>
            ))}
            <text x={62 + plotWidth / 2} y="256" textAnchor="middle">
              {axisLabel(axis)}
            </text>
            <line className={css.cursor} x1={X(probe)} x2={X(probe)} y1="34" y2="218" />
            <g data-dps-series={drawn}>
            {series.map(({ b, ys, selected }, index) => {
              let path = '';
              ys.forEach((y, i) => {
                if (y === null) return;
                const x = X(points[i]);
                path +=
                  i === 0 || ys[i - 1] === null
                    ? ' M' + x + ',' + Y(y)
                    : timing
                      ? ' H' + x + ' V' + Y(y)
                      : ' L' + x + ',' + Y(y);
              });
              return (
                <g key={b.id} clipPath={'url(#' + clipId + ')'}>
                  <path
                    d={path}
                    fill="none"
                    stroke={color(index)}
                    strokeWidth="2.5"
                    strokeDasharray={index % 2 === 1 ? '7 3' : undefined}
                  />
                  {selected !== null && <circle fill={color(index)} cx={X(probe)} cy={Y(selected)} r="4" />}
                </g>
              );
            })}
            </g>
          </svg>
          <label className={`${css.probe} ${css.curveProbe}`}>
            <input
              type="range"
              aria-label={t('compare.inspect', { axis: axisLabel(axis) })}
              min={0}
              max={range}
              value={probe}
              onChange={(e) => inspect(+e.target.value)}
            />
            <output>{t('legend.at', { axis: axisLabel(axis), value: fmt(probe) })}
              {series.map((row, i) => <span key={row.b.id}>
                <i style={{ borderColor: color(i), borderStyle: i % 2 ? 'dashed' : 'solid' }} />
                {t('compare.numbered', { number: i + 1, name: legendValue(row) })}
              </span>)}
            </output>
          </label>
        </div>
      ) : (
        <svg
          ref={chart}
          className={css.rowPlot}
          viewBox={'0 0 400 ' + ((view === 'timeline' ? 36 : 20) + series.length * 36)}
          role="img"
          aria-label={
            view === 'bars'
              ? showingHealing ? t('compare.bars.aria.healing', { metric: metrics[metric], count: allies })
                : t('compare.bars.aria', { metric: metrics[metric] })
              : t('compare.burst.aria')
          }
        >
          <text x="12" y="16">
            {view === 'bars' ? metrics[metric] : t('compare.burst.axis')}
          </text>
          {series.map((row, i) => {
            const y = 44 + 36 * i,
              start = 14,
              span = 312;
            const r = row.burst;
            const timeX = (t: number) => start + (span * t) / lastTime;
            return (
              <g key={row.b.id}>
                <text x="12" y={y - 9}>
                  {row.b.skill ? t('compare.row.skill', { number: i + 1, name: profile(row.b).name, slot: row.b.skill })
                    : t('compare.row.normal', { number: i + 1, name: profile(row.b).name })}
                </text>
                <line x1={start} x2={start + span} y1={y} y2={y} />
                {view === 'bars' ? (
                  <>
                    {/* Drawn full length and scaled from its left end to its value, so a new
                        value glides there (motion.css) rather than cutting. The scale is all
                        inline, so the saved picture (lib/dps/comparisonImage) draws it too. */}
                    {row.selected !== null && (
                      <rect
                        x={start}
                        y={y - 5}
                        height="10"
                        width={span}
                        fill={color(i)}
                        data-dps-bar=""
                        data-dps-bar-in={drawn}
                        style={{ transform: `scaleX(${row.selected / highest})`, transformBox: 'fill-box', transformOrigin: 'left', '--bar-i': i } as CSSProperties}
                      />
                    )}
                    <text x="391" y={y + 4} textAnchor="end">
                      {fmt(row.selected)}
                    </text>
                  </>
                ) : r?.seconds != null ? (
                  <>
                    <path stroke={color(i)} strokeWidth="3" d={`M ${start} ${y} H ${timeX(r.seconds)}`} />
                    {r.repeat !== null && (
                      <>
                        <path
                          stroke={color(i)}
                          strokeWidth="3"
                          strokeDasharray="3 3"
                          d={`M ${timeX(r.seconds)} ${y} h ${(span * (r.recovery ?? 0)) / lastTime}`}
                        />
                        <path
                          stroke={color(i)}
                          strokeWidth="3"
                          d={`M ${timeX(r.seconds + (r.recovery ?? 0))} ${y} H ${timeX(r.seconds + r.repeat)}`}
                        />
                        <circle cx={timeX(r.seconds + r.repeat)} cy={y} r="4" fill={color(i)} />
                      </>
                    )}
                    <circle cx={timeX(r.seconds)} cy={y} r="4" fill={color(i)} />
                  </>
                ) : (
                  <text x="391" y={y + 4} textAnchor="end">
                    —
                  </text>
                )}
              </g>
            );
          })}
          {view === 'timeline' &&
            [0, 0.5, 1].map((f) => (
              <text key={f} x={14 + f * 312} y={29 + series.length * 36} textAnchor="middle">
                {t('unit.seconds', { value: fmt(f * lastTime) })}
              </text>
            ))}
        </svg>
      )}
      {view === 'curve' && (
        <details className={css.chartSettings}>
          <summary>{t('compare.settings')}</summary>
          <div className={css.controls}>
            <Pick label={t('compare.zoom')} value={zoom} options={zoomOptions} change={setZoom} />
            <label className={css.field}>
              {t('compare.axisMax', { axis: axisLabel(axis) })}
              <input type="number" min={1} max={axis === 'def' ? undefined : defaultRange}
                placeholder={String(defaultRange)} value={limits[axis] ?? ''}
                onChange={event => {
                  const next = event.currentTarget.valueAsNumber;
                  const max = axis === 'def' ? Infinity : defaultRange;
                  setLimits(previous => ({ ...previous, [axis]: Number.isFinite(next) ? Math.min(max, Math.max(1, next)) : undefined }));
                }} />
            </label>
            {inspected && <button type="button" className="ghost btn-sm" onClick={() => {
              setInspection(null);
              if (target[axis] > range) setLimits(previous => ({ ...previous, [axis]: undefined }));
            }}>{t('compare.resetProbe')}</button>}
          </div>
        </details>
      )}
      {view === 'timeline' && (
        <div className={css.legend}>
          {series.map((row, index) => (
            <span key={row.b.id}>
              <i style={{ background: color(index) }} />{t('compare.numbered', { number: index + 1, name: names[index] })}{' '}
              <strong>{legendValue(row)}</strong>
            </span>
          ))}
        </div>
      )}
      </>}
      {(!showingDamageTime || hasDamageTimeline) && <div className={css.actions} aria-label={t('export.group')} role="group">
        {(['condensed', 'detailed'] as const).map((view) => (
          <button
            type="button"
            key={view}
            className="btn btn-sm"
            disabled={!!saving || !builds.length}
            onClick={() => void save(view)}
          >
            {t(`export.${view}`)}
          </button>
        ))}
      </div>}
      {preview && (
        <ImportDialog
          title={t(`export.preview.${preview.view}`)}
          className={'account-dialog-fit ' + css.previewDialog}
          onClose={() => {
            setPreview(null);
            setPreviewUrl('');
          }}
          actions={
            <button
              className="btn primary btn-sm"
              onClick={() => downloadBlob(preview.blob, 'arkpedia-dps-' + preview.view + '.png')}
            >
              {t('export.save')}
            </button>
          }
        >
          {previewUrl && (
            <ContentImg className={css.previewImage} src={previewUrl} alt={t('export.alt')} />
          )}
        </ImportDialog>
      )}
      {saving && <small role="status">{t('export.preparing')}</small>}
      {exportError && <small role="alert">{exportError}</small>}
    </section>
  );
}
