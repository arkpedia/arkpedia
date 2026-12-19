import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { targetControls } from '../../lib/dps/controls';
import { damageCasts, damagePerActivation, damageTimeline } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { frame } from '../../lib/dps/skillCasts';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);

function build(id: string, skill: number, code?: string, overrides?: Partial<Build>) {
  const p = profiles.find(profile => profile.id === id)!;
  const index = [p.module, p.alternateModule, p.thirdModule].findIndex(m => m && m.name === code);
  if (code) assert(index >= 0, id + ' ' + code);
  return normalize({ ...createBuild(p, 1), skill, stage: code ? 3 : 0, alternateModule: index === 1,
    thirdModule: index === 2, ...overrides });
}

function starts(b: Build, seconds = 120, grunt = false) {
  const timeline = damageTimeline(b, grunt ? { ...initialTarget, tier: 'Grunt' } : initialTarget)!;
  return damageCasts(timeline, 0, seconds, true, 2).map(c => c.start);
}

test('caster and supporter SP rates replace self bonuses and stack independent traits only once', () => {
  const mostima = build('mostma', 3);
  assert.equal(frame(starts(mostima)[0]), Math.ceil(30 * 30 / 1.4));
  const upgraded = build('mostma', 3, 'SPC-X');
  assert.equal(frame(starts(upgraded)[0]), Math.ceil(30 * 30 / 1.9));
  assert.equal(frame(starts({ ...upgraded, stage: 2 })[0]), Math.ceil(30 * 30 / 1.7));
  assert.equal(starts(build('lisa', 2, 'DEC-X'))[0], 50); // 80 / (1 + .4 + .2)
  assert.equal(starts(build('clour', 2, 'MAR-X'))[0], 215 / 30);
  const vina = build('siege2', 2);
  assert.equal(starts({ ...vina, nearbyAllies: 1 })[0], 70);
  assert.equal(starts({ ...vina, nearbyAllies: 2 })[0], 1400 / 30);
});

test('HP, blocking, device placement and isolation affect the repeat clock', () => {
  const aak = build('haak', 1, 'GEE-X');
  assert.deepEqual(starts(aak), [10, 70]);
  assert.deepEqual(starts({ ...aak, spCondition: true }), [8, 62, 116]);
  const eunectes = build('zumama', 2, 'HES-X');
  assert.deepEqual(starts(build('zumama', 2)), []);
  assert.equal(starts(eunectes)[0], 65);
  assert.equal(starts({ ...eunectes, spCondition: true })[0], 8.4);
  assert.equal(starts(build('zumama', 2, 'HES-Y', { moduleActive: true }))[0], 325 / 30);
  assert.equal(starts(build('ironmn', 1, 'CRA-X', { spCondition: true }))[0], 625 / 30);
  assert.equal(starts(build('pasngr', 2, 'CHA-X', { spCondition: true }))[0], 16);
});

test('deployment rolls, post-activation refunds and scheduled pulses do not become a permanent rate', () => {
  assert.equal(starts(build('amgoat', 1))[0], 3);
  assert.equal(starts(build('amgoat', 1, undefined, { spCondition: true }))[0], 0);
  assert.equal(starts(build('lava2', 1, 'SPC-X'))[0], 5);
  assert.deepEqual(starts(build('almond', 2, 'HOK-X'), 60), [10, 27, 56]);
  assert.deepEqual(starts(build('almond', 2, 'HOK-X', { potential: 5 }), 60), [10, 25, 54]);
  // 2 SP pulses at 6, 12, 18. Ignore 24, 30, 36 while active. Pulses resume
  // after expiry, on deployment time. No credit for a random 5 SP proc.
  assert.deepEqual(starts(build('ifrit', 3, 'BLA-X'), 80), [22, 64]);
  assert.equal(starts(build('ifrit', 3, 'BLA-X', { potential: 6 }))[0], 22);
});

test('SP on attack depends on tier and successful normal attacks, separately from base auto recovery', () => {
  const ceobe = build('cerber', 3, 'CCR-Y');
  assert(targetControls([ceobe]).recoveryTier);
  assert(!targetControls([{ ...ceobe, stage: 0 }]).recoveryTier);
  assert.equal(starts(ceobe)[0], 16);
  assert.equal(starts(ceobe, 120, true)[0], 25);
  const eliteBonus = build('toledo', 1, 'UMD-Y');
  assert.equal(starts(eliteBonus)[0], 16);
  assert.equal(starts(eliteBonus, 120, true)[0], 20);
  assert.equal(starts(build('leizi', 1, 'CHA-X'))[0], 11);
  const swire = build('swire', 2, 'INS-X');
  assert(starts({ ...swire, spCondition: true })[0] < starts(swire)[0]);
  const offensive = build('halo2', 2, 'DEC-X');
  const attack = damageTimeline(offensive, initialTarget)!;
  assert.equal(attack.recovery?.rate, undefined);
  // DEC-X gives 107 initial ASPD. Each of the first three basics
  // applies Slow and adds 1 ASPD before the next attack starts.
  const frames = [107, 108, 109, 110].map(speed => Math.round(57 * 100 / speed));
  assert.equal(frame(starts(offensive)[0]), frames.reduce((a, b) => a + b));
});

test('Snow Hunter includes the Cloudbeast once and recharges on attacks between reloads', () => {
  const hunter = build('snhunt', 1);
  const result = calculate(hunter, initialTarget);
  assert(Math.abs(result.damage - 2500.76) < 1e-5);
  assert(Math.abs(damagePerActivation(hunter, initialTarget, result)! - 3992.56) < 1e-5);
  const model = damageTimeline(hunter, initialTarget)!;
  assert.deepEqual(damageCasts(model, 0, 28, true).map(c => c.start), [6.4, 12.8, 25.6]);
});
