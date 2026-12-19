import { calculate, initialTarget, type Build, type DamageType, type Target } from './calculator';
import { moduleData } from './moduleData';
import { damagePerActivation, damageTimeline } from './damageTimeline';
import { healingMeasures } from './healing';

const hpAxes = [
  ['def', 'Physical'],
  ['res', 'Arts'],
  ['elementalRes', 'Elemental'],
] as const satisfies readonly [keyof Target, DamageType][];

export type DefenseAxis = (typeof hpAxes)[number][0] | 'injuryRes';
const healingMetrics = ['hps', 'healingPerHeal', 'totalHealing', 'elementalPerHeal', 'elementalPerSecond',
  'totalElementalRecovery', 'injuryBarrier'] as const;
type HealingMetric = typeof healingMetrics[number];
export type ChartMetric = 'dps' | 'damage' | 'damagePerHit' | 'totalSkillDamage' | HealingMetric | 'injuryRate' | 'injury' | 'seconds' | 'repeat';
export function isHealingMetric(metric: ChartMetric): metric is HealingMetric {
  return healingMetrics.some(value => value === metric);
}

const unmitigated = { def: 0, res: 0, elementalRes: 0, injuryRes: 0 } as const;
const opening = 'None';
type Result = ReturnType<typeof calculate>;
const hasInjury = (result: Result) => result.injury > 0 || result.periodic > 0;

// An aura can build injury or expose a conditional effect without dealing
// direct HP damage. Only standalone recovery and ally hits omit enemy inputs.
export function usesEnemyTarget(result: Result) {
  return result.available && (result.damage > 0 || hasInjury(result) || result.effects.length > 0
    || !!result.summon?.injury || (!result.healing && !result.friendlyFire));
}

// Weakness chooses a single damage type after comparing both defenses.
// A neutral target always ties, so the default Arts hit hides DEF.
const usesWeakness = (b: Build) => b.operator === 'makoto' && b.skill === 3 || b.operator === 'chen3' && b.elite > 0 && b.skill > 0;

// Ceobe's Arts rider vanishes against zero DEF. Probe both inputs even
// when the neutral result consists of a single damage type.
const usesDefScaling = (b: Build) => b.operator === 'cerber' && b.elite > 0 && b.skill > 0;

export function targetControls(builds: Build[]) {
  const neutral = { ...initialTarget, ...unmitigated, burst: opening };
  const defenses = new Set<DefenseAxis>();
  const bursts = new Set<string>();
  for (const build of builds) {
    if (usesWeakness(build)) defenses.add('def');
    if (usesDefScaling(build)) { defenses.add('def'); defenses.add('res'); }
    const normal = calculate(build, neutral);
    const burst = normal.element ? calculate(build, { ...neutral, burst: normal.element }) : normal;
    const buildup = hasInjury(normal) || (normal.summon?.injury ?? 0) > 0
      || normal.effects.some(effect => effect.type === 'Injury');
    for (const [axis, component] of hpAxes) {
      if (normal.components[component] > 0 || burst.components[component] > 0
        || normal.effects.some(effect => effect.type === component) || burst.effects.some(effect => effect.type === component)) defenses.add(axis);
    }
    if (build.operator === 'amiya3' && build.skill === 2) defenses.add('res');
    if (buildup) defenses.add('injuryRes');
    if (buildup || normal.effects.some(effect => effect.type === 'Elemental')) defenses.add('elementalRes');
    if (normal.element && (buildup || burst.interval !== normal.interval
      || Object.keys(normal.components).some(type => burst.components[type as DamageType] !== normal.components[type as DamageType]))) {
      bursts.add(normal.element);
    }
  }
  const recoveryTier = builds.some(build => {
    const code = moduleData(build)?.code;
    return (code === 'UMD-Y' || code === 'CCR-Y') && damageTimeline(build, neutral)?.recovery?.kind === 'time';
  });
  return { defenses, bursts: [...bursts], buildup: defenses.has('injuryRes'), recoveryTier };
}

export function chartControls(builds: Build[], target: Target, preferred?: ChartMetric) {
  const neutral = { ...target, ...unmitigated };
  const current = builds.map(build => calculate(build, neutral));
  const firstContact = target.burst === opening ? current : builds.map(build => calculate(build, { ...neutral, burst: opening }));
  const burstTimeline = firstContact.some(result => result.injury > 0);
  const damage = current.some(result => result.damage > 0);
  const rate = current.some(result => (result.dps ?? 0) > 0);
  const healing = current.some(result => result.hps !== null);
  const instantHeal = current.some(result => result.healing?.cast);
  const injury = current.some(result => result.injury > 0);
  const injuryRate = current.some(result => (result.injuryRate ?? 0) > 0);
  const metrics: ChartMetric[] = [];
  if (rate) metrics.push('dps');
  if (damage) metrics.push('damage', 'damagePerHit');
  if (builds.some((build, index) => build.skill && damagePerActivation(build, neutral, current[index]) !== null)) metrics.push('totalSkillDamage');
  const heals = builds.flatMap((build, i) => current[i].healing ? [healingMeasures(build, current[i].healing!, 1)] : []);
  metrics.push(...healingMetrics.filter(metric => heals.some(output => output[metric] !== null)));
  if (injuryRate) metrics.push('injuryRate');
  if (injury) metrics.push('injury');
  if (burstTimeline) metrics.push('seconds', 'repeat');
  // Utility skills can have a meaningful zero-damage result at the selected target.
  if (!metrics.length) metrics.push('damage');
  const singleAction = current.some(result => result.damage > 0 && result.interval === null);
  const phasedCasts = current.length > 0 && current.every((result, i) =>
    result.damage > 0 && (result.timing?.mainBasis || result.timing?.count && builds[i].operator === 'iana' && builds[i].skill === 2));
  const defaultMetric = phasedCasts ? 'totalSkillDamage' : damage
    ? singleAction || !rate ? 'damage' : 'dps'
    : burstTimeline && (injuryRate || !injury) ? 'seconds' : injury ? 'injury'
      : instantHeal ? 'healingPerHeal' : healing ? 'hps' : metrics[0];
  const metric = preferred && metrics.includes(preferred) ? preferred : defaultMetric;

  let axes: DefenseAxis[];
  if (isHealingMetric(metric)) {
    axes = [];
  } else if (metric === 'totalSkillDamage') {
    axes = hpAxes.flatMap(([axis]) => builds.some((build, index) => {
      if (!build.skill) return false;
      const modified = { ...neutral, [axis]: axis === 'def' ? 3000 : 100 };
      return damagePerActivation(build, modified, calculate(build, modified)) !== damagePerActivation(build, neutral, current[index]);
    }) ? [axis] : []);
  } else if (metric === 'damage' || metric === 'damagePerHit' || metric === 'dps') {
    axes = hpAxes.map(([axis, component]) => ({
      axis,
      amount: current.reduce((sum, result) => sum + (metric === 'dps'
        ? result.interval ? result.components[component] / result.interval : 0
        : result.components[component]), 0),
    })).filter(row => row.amount > 0).sort((a, b) => b.amount - a.amount).map(row => row.axis);
    if (builds.some(usesWeakness) && !axes.includes('def')) axes.push('def');
  } else {
    const timing = metric === 'seconds' || metric === 'repeat';
    const scenario = timing ? { ...neutral, burst: opening } : neutral;
    const results = timing ? firstContact : current;
    const measure = timing ? 'injury' : metric;
    const sample = { def: 3000, res: 100, elementalRes: 100 };
    axes = ['injuryRes', ...hpAxes.flatMap(([axis]) => builds.some((build, index) => {
      const modified = calculate(build, { ...scenario, [axis]: sample[axis] });
      return Math.abs((modified[measure] ?? 0) - (results[index][measure] ?? 0)) > 1e-8;
    }) ? [axis] : [])];
  }
  if (['damage', 'damagePerHit', 'dps', 'totalSkillDamage'].includes(metric) &&
    builds.some((b, i) => (usesDefScaling(b) || usesWeakness(b)) &&
      (metric !== 'dps' || current[i].interval) &&
      (metric !== 'totalSkillDamage' || damagePerActivation(b, neutral, current[i]) !== null))) {
    if (!axes.includes('def')) axes.push('def');
    if (!axes.includes('res')) axes.push('res');
  }
  return { metrics, defaultMetric, metric, axes, burstTimeline };
}
