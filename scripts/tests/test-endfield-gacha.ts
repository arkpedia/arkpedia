import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bannersOn, buildSimulator, headhunt, historyCsv, issueReward, newSession, nextRates, openIssue, ratesAt, readSimulator, shareOf, urgentRecruitment, type GachaRecord, type Item, type Session } from '../../endfield/lib/gacha';
import type { Entry } from '../../endfield/lib/calendar';

const rates = { six: 0.008, five: 0.08, four: 0.912 };
const chartered = { rates, risesAt: 66, rise: 0.05, fiveWithin: 10, sixWithin: 80, upWithin: 120, urgentAt: [30], dossierAt: 60, tokenEvery: 240 };
const issue = { rates: { six: 0.04, five: 0.15, four: 0.81 }, fiveWithin: 10, sixWithinIssues: 4, upWithinIssues: 8, rewardAt: 10, rewardEvery: 8 };
const pool = { five: ['f1', 'f2'], four: ['q1'] };
const record: GachaRecord = {
  headhunting: { 'Chartered Headhunting': chartered, 'RE-Factor Headhunting': { ...chartered, urgentAt: [30, 60, 90] } }, issue: { 'Arsenal Issue': issue },
  pools: [
    { id: 'a', kind: 'Chartered Headhunting', version: '1.6', up: 'old', six: ['old', 'older', 'oldest', 's1', 's2'], ...pool },
    { id: 'oldest', kind: 'Chartered Headhunting', version: '1.5', up: 'older', six: ['older', 'oldest', 's1', 's2'], ...pool },
    { id: 'b', kind: 'Chartered Headhunting', version: '1.7', up: 'new', six: ['new', 'old', 'older', 's1', 's2'], ...pool },
    { id: 'r', kind: 'RE-Factor Headhunting', up: 'old', six: ['old', 's1', 's2'], ...pool },
    { id: 'w1', kind: 'Arsenal Issue', version: '1.6', up: 'blade', upShare: 0.25, six: ['blade', 'x1'], five: ['w5'], four: ['w4'] },
    { id: 'w2', kind: 'Arsenal Issue', version: '1.7', up: 'blade', upShare: 0.25, six: ['blade', 'x1', 'x2', 'x3'], five: ['w5'], four: ['w4'] },
  ],
};
const item = (id: string, rarity: 6 | 5 | 4): [string, Item] => [id, { id, name: id.toUpperCase(), rarity, image: `/${id}.webp`, word: 'Guard' }];
const items = Object.fromEntries([...['new', 'old', 'older', 'oldest', 's1', 's2', 'next', 'blade', 'x1', 'x2', 'x3'].map(id => item(id, 6)), ...['f1', 'f2', 'w5'].map(id => item(id, 5)), ...['q1', 'w4'].map(id => item(id, 4))]);
const entry = (id: string, kind: string, from: string, to: string | null, more: Partial<Entry>): Entry => {
  const both = (time: string) => ({ asia: `${time}T04:00:00Z`, americas: `${time}T17:00:00Z` });
  return { id, kind, group: kind.includes('Issue') ? 'issue' : 'headhunting', name: id, start: both(from), end: to ? both(to) : null, ...more };
};
const who = (...ids: string[]) => ids.map(id => ({ id, name: id }));
const now = Date.parse('2030-01-10T10:00:00Z');
const versions = [
  { version: '1.7', entries: [
    entry('issue', 'Arsenal Issue', '2030-01-01', null, { weapons: who('blade') }),
    entry('rerun', 'RE-Factor Headhunting', '2030-01-10', '2030-01-20', { operators: who('old') }),
    entry('now', 'Chartered Headhunting', '2030-01-01', '2030-01-20', { operators: who('new') }),
    entry('gone', 'RE-Factor Headhunting', '2029-12-01', '2030-01-01', { operators: who('old') }),
    entry('party', 'Challenge Event', '2030-01-01', '2030-01-20', {}),
  ] },
];
const build = (entries = versions[0].entries) => buildSimulator(record, [{ version: '1.7', entries }], items, now);
const simulator = build(), banner = (id: string) => simulator.banners.find(found => found.entry.id === id)!;
/** A repeatable run of luck. */
const seeded = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
/** Never a 6★ nor a 5★ unless it is owed; the first of any list, and never the rate-up. */
const unlucky = () => 0.9999999;

test('the open banners are matched to their line-up by kind, rate-up and version', () => {
  assert.deepEqual(simulator.banners.map(({ entry: { id } }) => id), ['now', 'rerun', 'issue']);
  // The same weapon in two versions: this one's others.
  assert.deepEqual(banner('issue').six, ['blade', 'x1', 'x2', 'x3']);
  assert.equal('oldest' in simulator.items, false);
  // Each server's own opening.
  assert.deepEqual(bannersOn(simulator, 'asia', now).map(({ entry: { id } }) => id), ['now', 'rerun', 'issue']);
  assert.deepEqual(bannersOn(simulator, 'americas', now).map(({ entry: { id } }) => id), ['now', 'issue', 'rerun']);
  assert.deepEqual(readSimulator(JSON.parse(JSON.stringify(simulator))), simulator);
  assert.equal(readSimulator({ error: 1 }), null);
});

test('an announced Chartered banner gets the line-up its notice gives, or is left out', () => {
  const soon = (more: Partial<Entry>) => build([entry('soon', 'Chartered Headhunting', '2030-01-20', '2030-02-01', more)]).banners;
  assert.deepEqual(soon({ operators: who('next'), earlier: who('new', 'old') })[0].six, ['next', 'new', 'old', 's1', 's2']);
  assert.deepEqual(soon({ operators: who('next') }), []);
  assert.deepEqual(soon({ operators: who('stranger'), earlier: who('new', 'old') }), []);
  assert.deepEqual(soon({ operators: [{ name: 'Unnamed yet' }], earlier: who('new', 'old') }), []);
});

test('the 6★ rate climbs from pull 66 and is certain on pull 80', () => {
  const six = (n: number) => +ratesAt(chartered, n).six.toFixed(4);
  assert.deepEqual([1, 65, 66, 67, 79, 80].map(six), [0.008, 0.008, 0.058, 0.108, 0.708, 1]);
  for (let n = 1; n <= 80; n++) assert.ok(Math.abs(Object.values(ratesAt(chartered, n)).reduce((a, b) => a + b) - 1) < 1e-9);
});

test('the worst luck meets every headhunting guarantee on its own pull', () => {
  const { session, pulls } = headhunt(banner('now'), newSession(), 240, unlucky);
  assert.deepEqual(pulls.flatMap(({ rarity, number }) => rarity === 5 ? [number] : []).slice(0, 3), [10, 20, 30]);
  assert.deepEqual(pulls.filter(({ rarity }) => rarity === 6).map(({ number, guarantee, up }) => [number, guarantee, !!up]),
    [[80, 'six', false], [120, 'up', true], [200, 'six', false]]);
  assert.equal(session.upDone, true);
  assert.equal(session.urgent, 1);
  assert.equal(session.count, 240);
});

test('the rates shown are those of the next pull, guarantees included', () => {
  const at = (more: Partial<Session>) => nextRates(banner('now'), { ...newSession(), ...more });
  assert.deepEqual(at({}), rates);
  assert.deepEqual(at({ sinceFive: 9 }), { six: 0.008, five: 0.992, four: 0 });
  assert.deepEqual(at({ count: 119 }), { six: 1, five: 0, four: 0 });
  assert.deepEqual(at({ count: 119, upDone: true }), rates);
  assert.deepEqual(nextRates(banner('issue'), newSession()), issue.rates);
});

test('a banner in use stays when it ends, after the others', () => {
  const later = Date.parse('2030-02-01T00:00:00Z');
  assert.deepEqual(bannersOn(simulator, 'asia', later).map(({ entry }) => entry.id), ['issue']);
  assert.deepEqual(bannersOn(simulator, 'asia', later, id => id === 'now').map(({ entry }) => entry.id), ['issue', 'now']);
});

test('the rate-up is owed once, and not after it came by itself', () => {
  const early: Session = { ...newSession(), count: 119, sinceSix: 5, upDone: true };
  assert.equal(headhunt(banner('now'), early, 1, unlucky).pulls[0].rarity, 4);
  assert.equal(headhunt(banner('now'), { ...early, upDone: false }, 1, unlucky).pulls[0].id, 'new');
});

test('a free ten moves no counter, ends no guarantee and holds a 5★', () => {
  const thirty = headhunt(banner('rerun'), newSession(), 30, unlucky).session;
  const { session, pulls } = urgentRecruitment(banner('rerun'), thirty, unlucky);
  assert.deepEqual(pulls.map(({ rarity }) => rarity), [4, 4, 4, 4, 4, 4, 4, 4, 4, 5]);
  assert.deepEqual({ ...session, history: 0, urgent: 0 }, { ...thirty, history: 0, urgent: 0 });
  assert.equal(session.urgent, 0);
  assert.equal(urgentRecruitment(banner('rerun'), session, unlucky).pulls.length, 0);
  const lucky = urgentRecruitment(banner('rerun'), thirty, () => 0);
  assert.ok(lucky.pulls.every(({ up }) => up));
  assert.equal(lucky.session.upDone, false);
  assert.equal(headhunt(banner('rerun'), newSession(), 120, unlucky).session.urgent, 3);
});

test('an issue is ten weapons, with its guarantees and rewards', () => {
  let session = newSession();
  const sixes: [number, string | undefined, string | undefined][] = [];
  for (let i = 0; i < 18; i++) {
    const next = openIssue(banner('issue'), session, unlucky);
    assert.ok(next.pulls.some(({ rarity }) => rarity >= 5));
    for (const { rarity, number, guarantee, free } of next.pulls) if (rarity === 6) sixes.push([number, guarantee, free]);
    session = next.session;
  }
  assert.deepEqual(sixes, [[4, 'six', undefined], [8, 'up', undefined], [12, 'six', undefined], [16, 'six', undefined], [18, undefined, 'reward']]);
  assert.equal(session.crates, 1);
  assert.equal(session.history.length, 181);
  assert.deepEqual([9, 10, 17, 18, 26, 34].map(count => issueReward(issue, count)), [null, 'crate', null, 'up', 'crate', 'up']);
});

test('over many pulls the shares are the stated ones', () => {
  const luck = seeded(7), run = headhunt(banner('now'), newSession(), 200_000, luck).pulls.filter(({ rarity }) => rarity === 6);
  assert.ok(Math.abs(run.filter(({ up }) => up).length / run.length - 0.5) < 0.02);
  const total = [...banner('now').six].reduce((sum, id) => sum + shareOf(banner('now'), id), 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.equal(shareOf(banner('issue'), 'x1'), 0.25);
});

test('the history is a row a pull', () => {
  const { session } = headhunt(banner('now'), newSession(), 2, () => 0);
  assert.equal(historyCsv(banner('now'), items, session.history), '﻿pull,operator,rarity,rate_up,guarantee,free,banner,banner_type\r\n1,NEW,6,1,0,0,now,Chartered Headhunting\r\n2,NEW,6,1,0,0,now,Chartered Headhunting\r\n');
});
