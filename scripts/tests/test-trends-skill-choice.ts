import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import snapshot from '../../config/preview-community-statistics.json';
import type { CommunityRosterRankings, RosterRanking } from '../../lib/community/rankings';
import { initialTarget, type Profile } from '../../lib/dps/calculator';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import type { Owned } from '../../lib/planner/roster';
import { DEFAULT_SKILL_MIN_MASTERIES, defaultSkill, defaultSkillReason } from '../../lib/trends/defaultSkill';
import { highestSkillLabel, skillDrivingAxis, trendBuild, trendDefaultSkill, trendPoints, type Axis, type TrendsOperator } from '../../lib/trends/metrics';
import { readSkillChoices, writeChoices } from '../../lib/trends/urlState';

const roster = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
const profile = (name: string) => roster.find(entry => entry.name === name)!;
const operator = (name: string, className: string | null = null): TrendsOperator => {
  const { branch, rarity } = profile(name);
  return { name, class: className, branch, rarity, releaseAt: '2020-01-16T16:00:00Z' };
};
const row = (name: string, m3: number[], e2: number): RosterRanking =>
  ({ operator: name, owned: e2, builds: e2, e2, m9: 0, m3, unraised: 0, maxed: 0 });
const rankings = (...rows: RosterRanking[]): CommunityRosterRankings => ({ contributors: 100, roster: rows });
const scenario = { x: 'rarity', target: initialTarget, enemies: 1, allies: 1, today: 0 } as const;
const read = (name: string, y: Axis, extra: Partial<Parameters<typeof trendPoints>[2]> = {}) =>
  trendPoints([operator(name)], roster, { ...scenario, y, ...extra })[0];

test('the default skill is the one most accounts raise to Mastery 3, with stated rules for ties and thin samples', () => {
  // 30 of 40 E2 builds hold S3 at M3.
  assert.deepEqual(defaultSkill([1, 2, 3], 6, { m3: [1, 2, 30], e2: 40 }), { slot: 3, reason: 'community', share: 75 });
  assert.equal(defaultSkillReason({ slot: 3, reason: 'community', share: 75 }), 'Most mastered: M3 on 75% of E2 builds');
  assert.deepEqual(defaultSkill([1, 2, 3], 6, { m3: [9, 20, 4], e2: 50 }), { slot: 2, reason: 'community', share: 40 });
  // A tie goes to the later skill.
  assert.equal(defaultSkill([1, 2, 3], 6, { m3: [8, 8, 2], e2: 30 }).slot, 2);
  // Fewer masteries than the minimum, no row, or no counts: the last unlocked skill stands in.
  const thin = Array.from({ length: 3 }, (_, index) => index === 0 ? DEFAULT_SKILL_MIN_MASTERIES - 1 : 0);
  assert.deepEqual(defaultSkill([1, 2, 3], 6, { m3: thin, e2: 10 }), { slot: 3, reason: 'fallback' });
  assert.deepEqual(defaultSkill([1, 2], 5), { slot: 2, reason: 'fallback' });
  assert.equal(defaultSkillReason(defaultSkill([1, 2], 5)), 'Last skill: not enough community data yet');
  // Only unlocked skills compete: at Elite 1 the popular S3 is not available.
  assert.deepEqual(defaultSkill([1, 2], 6, { m3: [3, 4, 30], e2: 40 }), { slot: 2, reason: 'community', share: 10 });
  // 3★ operators have one skill; 1★ and 2★ have none.
  assert.deepEqual(defaultSkill([1], 3, { m3: [0, 0, 0], e2: 0 }), { slot: 1, reason: 'only' });
  assert.deepEqual(defaultSkill([], 2), { slot: 0, reason: 'none' });
  // An imported account's in-game default comes first, when it names an unlocked skill.
  assert.deepEqual(defaultSkill([1, 2, 3], 6, { m3: [1, 2, 30], e2: 40 }, 1), { slot: 1, reason: 'account' });
  assert.equal(defaultSkillReason({ slot: 1, reason: 'account' }), 'Your in-game default');
  assert.equal(defaultSkill([1, 2], 6, { m3: [3, 4, 30], e2: 40 }, 3).reason, 'community');
});

test('the community snapshot shape the app serves ranks real operators', () => {
  const rows = (snapshot as unknown as { cohorts: { all: { roster: RosterRanking[] } } }).cohorts.all.roster;
  const aak = rows.find(entry => entry.operator === 'Aak')!;
  assert.deepEqual([aak.m3, aak.e2], [[6, 2, 25], 39]);
  const choice = defaultSkill([1, 2, 3], 6, aak);
  assert.deepEqual([choice.slot, choice.reason, Math.round(choice.share!)], [3, 'community', 64]);
  // Every 4★ to 6★ operator with a row gets a slot it has.
  for (const entry of roster.filter(candidate => candidate.rarity >= 4)) {
    const build = trendBuild(entry);
    const found = trendDefaultSkill(build, entry.rarity, rows.find(candidate => candidate.operator === entry.name));
    assert.ok(entry.skills.some(skill => skill.slot === found.slot) || found.reason === 'none', entry.name);
  }
});

test('Default skills plots each operator with its default skill, whatever that does to the stat', () => {
  const popular = rankings(row('SilverAsh', [1, 2, 30], 40));
  const atk = read('SilverAsh', 'atk', { skillMode: 'default', rankings: popular });
  assert.deepEqual([atk.y.value, atk.plain?.y, atk.skill?.slot, atk.skill?.source], [2289, 763, 3, 'default']);
  // Truesilver Slash lowers DEF by 70%: the default skill still applies.
  const def = read('SilverAsh', 'def', { skillMode: 'default', rankings: popular });
  assert.deepEqual([def.y.value, def.plain?.y, def.skill?.slot], [134.1, 447, 3]);
  // Another community favourite changes the plotted value.
  const survival = read('SilverAsh', 'def', { skillMode: 'default', rankings: rankings(row('SilverAsh', [1, 30, 2], 40)) });
  assert.deepEqual([survival.y.value, survival.skill?.slot], [894, 2]);
  // Without community data the last skill stands in.
  assert.equal(read('SilverAsh', 'atk', { skillMode: 'default' }).skill?.slot, 3);
  // Highest names the skill that maximises the driving axis, and No skill plots the plain stat.
  const highest = read('SilverAsh', 'def', { skillMode: 'best', rankings: popular });
  assert.deepEqual([highest.y.value, highest.skill?.slot, highest.skill?.source], [894, 2, 'highest']);
  const none = read('SilverAsh', 'def', { skillMode: 'none', rankings: popular });
  assert.deepEqual([none.y.value, none.skill, none.plain], [447, undefined, undefined]);
});

test('operators without a choice of skill: 3★ use their only skill, 1★ and 2★ plot plain values', () => {
  // Melantha's only skill is ATK Up γ.
  const melantha = read('Melantha', 'atk', { skillMode: 'default' });
  assert.equal(melantha.skill?.slot, 1);
  assert.equal(profile('Melantha').skills.length, 1);
  assert.ok(melantha.y.value > melantha.plain!.y);
  assert.deepEqual(trendDefaultSkill(trendBuild(profile('Melantha')), 3), { slot: 1, reason: 'only' });
  for (const name of ['12F', 'Yato', 'Lancet-2', 'Castle-3']) {
    assert.equal(profile(name).skills.length, 0, name);
    for (const skillMode of ['none', 'default', 'best'] as const) {
      const point = read(name, 'atk', { skillMode });
      assert.deepEqual([point.skill, point.plain], [undefined, undefined], `${name} ${skillMode}`);
      assert.equal(point.y.value, read(name, 'atk').y.value);
    }
    assert.deepEqual(trendDefaultSkill(trendBuild(profile(name)), profile(name).rarity), { slot: 0, reason: 'none' });
  }
});

test('a chosen skill wins over every mode and is ignored when the build has not unlocked it', () => {
  const chosen = new Map([['svrash', 2]]);
  for (const skillMode of ['none', 'default', 'best'] as const) {
    const point = read('SilverAsh', 'atk', { skillMode, skillOverrides: chosen, rankings: rankings(row('SilverAsh', [1, 2, 30], 40)) });
    // Rules of Survival raises DEF, not ATK: the chosen skill shows with the plain ATK.
    assert.deepEqual([point.y.value, point.skill?.slot, point.skill?.source], [763, 2, 'chosen'], skillMode);
  }
  const def = read('SilverAsh', 'def', { skillMode: 'none', skillOverrides: chosen });
  assert.deepEqual([def.y.value, def.plain?.y, def.skill?.source], [894, 447, 'chosen']);
  // Other operators keep the mode.
  assert.equal(read('Surtr', 'atk', { skillMode: 'none', skillOverrides: chosen }).skill, undefined);
  // At Elite 1 S3 is locked, so a choice of S3 falls back to the mode.
  const owned = { elite: 1, level: 80, skillLevel: 7, masteries: {} } as Owned;
  const locked = read('SilverAsh', 'atk', { skillMode: 'default', skillOverrides: new Map([['svrash', 3]]), accountBuilds: { SilverAsh: owned } });
  assert.deepEqual([locked.skill?.slot, locked.skill?.source], [2, 'default']);
});

test('an imported account uses its in-game default skill, then the community rule', () => {
  const popular = rankings(row('SilverAsh', [1, 2, 30], 40));
  const owned = (defaultSkill?: number): Owned => ({ elite: 2, level: 90, skillLevel: 7, masteries: { 0: 3, 1: 3, 2: 3 }, trust: 100, potential: 1,
    ...(defaultSkill !== undefined && { defaultSkill }) });
  // In game the second skill is the default (index 1).
  const inGame = read('SilverAsh', 'def', { skillMode: 'default', rankings: popular, accountBuilds: { SilverAsh: owned(1) } });
  assert.deepEqual([inGame.skill?.slot, inGame.skill?.source, inGame.y.value], [2, 'default', 894]);
  assert.deepEqual(trendDefaultSkill(trendBuild(profile('SilverAsh'), 'none', false, owned(1)), 6, popular.roster![0], owned(1)), { slot: 2, reason: 'account' });
  // An import made before the field existed keeps the community default.
  const older = read('SilverAsh', 'def', { skillMode: 'default', rankings: popular, accountBuilds: { SilverAsh: owned() } });
  assert.deepEqual([older.skill?.slot, older.y.value], [3, 134.1]);
  assert.equal(trendDefaultSkill(trendBuild(profile('SilverAsh'), 'none', false, owned()), 6, popular.roster![0], owned()).reason, 'community');
  // The reader's own choice on the page still wins over the in-game default.
  const chosen = read('SilverAsh', 'def', { skillMode: 'default', rankings: popular, accountBuilds: { SilverAsh: owned(1) }, skillOverrides: new Map([['svrash', 3]]) });
  assert.deepEqual([chosen.skill?.slot, chosen.skill?.source], [3, 'chosen']);
});

test('the Highest label names the axis that drives the choice, and chosen skills round-trip through the address', () => {
  assert.equal(skillDrivingAxis('releaseDate', 'atk', true), 'atk');
  assert.equal(skillDrivingAxis('def', 'atk', true), 'atk');
  assert.equal(skillDrivingAxis('def', 'releaseDate', true), 'def');
  assert.equal(skillDrivingAxis('releaseDate', 'dp', true), undefined);
  // The option is named for the stat it maximises, never "Best skill".
  assert.equal(highestSkillLabel('releaseDate', 'atk'), 'Highest Attack skill');
  assert.equal(highestSkillLabel('def', 'rarity'), 'Highest Defense skill');
  assert.equal(highestSkillLabel('hp', 'atk'), 'Highest Attack skill (Y axis)');
  assert.equal(highestSkillLabel('block', 'def'), 'Highest Defense skill (Y axis)');
  const choices = new Map([['svrash', 2], ['surtr', 3]]);
  assert.equal(writeChoices(choices), 'svrash:2,surtr:3');
  assert.deepEqual([...readSkillChoices(writeChoices(choices))], [...choices]);
  // Anything that is not a skill slot is dropped, and an empty address means no choices.
  assert.deepEqual([...readSkillChoices('svrash:2,surtr:9,bad,amiya:0,:1,nian:3')], [['svrash', 2], ['nian', 3]]);
  assert.equal(readSkillChoices('').size, 0);
});

test('the page words the default skill and the Highest option as the English helpers do', async () => {
  // The helpers above stay English for these tests; the page words the same kinds through
  // TRENDS_TEXT, and an axis's name through the Operators page's sort names.
  const { TRENDS_TEXT } = await import('../../components/trends/strings');
  const { OPERATOR_TEXT } = await import('../../components/operators/strings');
  const { formatMessage } = await import('../../lib/i18n/siteText');
  const { highestSkill, AXES } = await import('../../lib/trends/metrics');
  const say = (key: keyof typeof TRENDS_TEXT.messages, params?: Record<string, string | number>) => formatMessage(TRENDS_TEXT.messages[key], params, 'en');
  for (const choice of [{ slot: 3, reason: 'community', share: 75.4 }, { slot: 3, reason: 'community' }, { slot: 1, reason: 'account' },
    { slot: 1, reason: 'only' }, { slot: 2, reason: 'fallback' }, { slot: 0, reason: 'none' }] as const) {
    const share = 'share' in choice ? choice.share : undefined;
    const worded = choice.reason === 'community' && share !== undefined
      ? say('operator.default.communityShare', { share: Math.round(share) }) : say(`operator.default.${choice.reason}`);
    assert.equal(worded, defaultSkillReason(choice), choice.reason);
  }
  const rosterAxes = AXES.filter(option => `sort.${option.value}` in OPERATOR_TEXT.messages);
  for (const option of rosterAxes) assert.equal(OPERATOR_TEXT.messages[`sort.${option.value}` as keyof typeof OPERATOR_TEXT.messages], option.label);
  for (const x of rosterAxes) for (const y of rosterAxes) {
    const { axis, which } = highestSkill(x.value, y.value);
    const suffix = !axis ? 'Stat' : which === 'x' ? 'X' : which === 'y' ? 'Y' : '';
    const label = say(`operators.skills.highest${suffix}`, axis && { axis: OPERATOR_TEXT.messages[`sort.${axis}` as keyof typeof OPERATOR_TEXT.messages] });
    assert.equal(label, highestSkillLabel(x.value, y.value));
    assert.equal(say(`operator.auto.highest${suffix}`, axis && { axis: OPERATOR_TEXT.messages[`sort.${axis}` as keyof typeof OPERATOR_TEXT.messages] }),
      `Auto uses the ${label.replace(/^Highest/, 'highest')}.`);
  }
});
