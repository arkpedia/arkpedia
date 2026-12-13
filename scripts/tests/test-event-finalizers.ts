import assert from 'node:assert/strict';
import { test } from 'node:test';
import events2027 from '../../data/events/events_2027.json';
import { publishedArt } from '../../lib/art/publishedArt';
import type { PullEventReward } from '../../lib/pulls/pulls';
import { fillRerunActivities } from '../../lib/pulls/schedule';
import type { EventRow } from '../../lib/schedule/eventRows';
import { modeReleaseRow } from '../../lib/schedule/modeReleases';
import { fillMissingModeLaunches, getAllEvents } from '../../lib/schedule/schedule';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';

const year = events2027 as ScheduleEvent[];

test('release finalizers skip outfits for timed events and already published modes', t => {
  const release = { events: getAllEvents(), eventRows: [] as EventRow[] };
  const mode = release.events.find(event => event.modeId)!;
  const deadline = '2027-02-10T11:00:00.000Z';
  const timed: ScheduleEvent = {
    ...mode, modeId: undefined, name: '[Rerun] Fixture Rerun', global: { ...mode.global, shopEndAt: deadline },
    get linkedSkinNames(): string[] { throw new Error('unnecessary timed event outfit lookup'); },
  };
  const length = year.length;
  t.after(() => { year.length = length; });
  year.push(timed, { ...mode, name: 'Renamed mode', get linkedSkinNames(): string[] { throw new Error('mode already present'); } });
  assert.equal(fillMissingModeLaunches(release), release);
  const reward = { name: 'Fixture', event: '  [RERUN] Fixture  Rerun ', rerun: true, op: 1 } as PullEventReward;
  const published = { ...reward, shopEndAt: '2027-03-01T11:00:00.000Z' };
  const [filled, kept] = fillRerunActivities([reward, published]);
  assert.equal(filled.shopEndAt, deadline);
  assert.equal(kept.shopEndAt, published.shopEndAt);
  assert.equal(reward.shopEndAt, undefined);
});

test('missing modes keep their dates, posters and outfits with all event names competing', t => {
  const length = year.length;
  t.after(() => { year.length = length; });
  // This weaker prefix match must not take outfits from the timed Duel Channel event.
  year.push({ ...year[0], name: 'Duel Channel: Ivy Vine Extension', modeId: 'fixture', linkedSkinNames: undefined });
  const full = getAllEvents();
  const modes = full.filter(event => event.modeId).map(event => ({ ...event, poster: publishedArt(event.poster) }));
  assert.ok(full.find(event => event.name === 'Duel Channel: Ivy Vine')?.linkedSkinNames?.includes('Requiem Vesperis'));
  assert.deepEqual(modes.find(event => event.modeId === 'fixture')?.linkedSkinNames, []);
  const filled = fillMissingModeLaunches({ events: [] as ScheduleEvent[], eventRows: [] as EventRow[] });
  assert.deepEqual(filled.events, modes);
  assert.deepEqual(filled.eventRows, modes.flatMap(event => modeReleaseRow(event) ?? []).sort((a, b) => a.start - b.start));
  assert.equal(fillMissingModeLaunches(filled), filled);
});
