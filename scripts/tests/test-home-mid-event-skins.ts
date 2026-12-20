import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import skins from '../../data/skins.json';
import confirmed from '../../data/skin-availability-windows.json';
import rotations from '../../data/skin-shop-rotations.json';
import eventRewards from '../../data/event-rewards.json';
import eventStores from '../../data/event-stores.json';
import regionalData from '../../data/regional-schedules.json';
import { getAllEvents } from '../../lib/schedule/schedule';
import { availableSkins, getSkinWindows, skinKey, type EventRewardCatalogue, type EventStoreCatalogue, type SkinWindow } from '../../lib/skins/skinAvailability';
import { regionalSkinWindows, type RegionalSchedules } from '../../lib/time/regional';
import { buildHomeSkinSchedule, selectHomeCarouselSkins } from '../../lib/home/homeSkinSchedule';
import type { Skin } from '../../lib/skins/skinTypes';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';

const makeSkin = (model: string, name: string, extra: Partial<Skin> = {}): Skin => ({
  model,
  name,
  series: 'MARTHE',
  seriesImage: null,
  code: null,
  illustrator: null,
  description: null,
  release: null,
  howToObtain: null,
  image: null,
  ...extra,
});

const makeEvent = (name: string, global: ScheduleEvent['global'], extra: Partial<ScheduleEvent> = {}): ScheduleEvent => ({
  name,
  poster: null,
  year: 2026,
  cn: { dateRange: null, note: null },
  global,
  tw: { dateRange: null, note: null },
  ...extra,
});

test('mid-event reward skin unlocks at globalReleaseAt and stays live through reward claim shopEndAt', () => {
  const wulfenite = makeSkin('Wulfenite', 'Bouncing Rhythms', {
    skinId: 'char_4171_wulfen@marthe#14',
    release: 'Positional Football Championship',
    howToObtain: '[CN] Positional Football Championship (Milestone Level 35 Reward)',
    sourceRegion: 'Global',
    globalReleaseAt: Date.parse('2026-11-30T15:00:00.000Z') / 1000,
  });
  const football = makeEvent('Positional Football Championship', {
    dateRange: '2026/11/23–2026/12/07',
    note: null,
    startAt: '2026-11-23T15:00:00.000Z',
    endAt: '2026-12-07T11:00:00.000Z',
    shopEndAt: '2026-12-10T11:00:00.000Z',
    timingSource: 'https://www.arknights.global/news/5162',
  }, { linkedSkinNames: ['Bouncing Rhythms'] });

  const rewards: EventRewardCatalogue = {
    events: {
      'Positional Football Championship': {
        groups: [{ kind: 'milestones', items: [{ kind: 'outfit', id: 'char_4171_wulfen@marthe#14', name: 'Wulfenite / Bouncing Rhythms' }] }],
      },
    },
  };
  const windows = getSkinWindows([wulfenite], [football], {
    confirmed: { entries: [] },
    rotations: { entries: [] },
    eventRewards: rewards,
    eventStores: { events: {} },
  });

  const reward = windows.find(w => w.skinIds.includes('Wulfenite / Bouncing Rhythms'));
  assert.ok(reward, 'Wulfenite reward window must be emitted at export time');
  assert.equal(reward.kind, 'reward');
  assert.equal(reward.estimated, undefined);
  assert.equal(reward.newRelease, true);
  assert.equal(reward.startAt, '2026-11-30T15:00:00.000Z');
  assert.equal(reward.endAt, '2026-12-10T11:00:00.000Z');

  // Absent before mid-event unlock even while the event itself is running.
  assert.deepEqual(availableSkins([wulfenite], windows, new Date('2026-11-24T12:00:00.000Z')), []);
  assert.deepEqual(availableSkins([wulfenite], windows, new Date('2026-11-30T14:59:59.000Z')), []);
  // Live at unlock instant, throughout stage close, and until shopEndAt claim close.
  assert.deepEqual(availableSkins([wulfenite], windows, new Date('2026-11-30T15:00:00.000Z')).map(skinKey), ['Wulfenite / Bouncing Rhythms']);
  assert.deepEqual(availableSkins([wulfenite], windows, new Date('2026-12-08T00:00:00.000Z')).map(skinKey), ['Wulfenite / Bouncing Rhythms']);
  assert.deepEqual(availableSkins([wulfenite], windows, new Date('2026-12-10T10:59:59.000Z')).map(skinKey), ['Wulfenite / Bouncing Rhythms']);
  // Absent once reward claiming closes.
  assert.deepEqual(availableSkins([wulfenite], windows, new Date('2026-12-10T11:00:00.000Z')), []);
});

test('login rewards close at event endAt while event exchanges stay open until shopEndAt; estimated events stay forecasts', () => {
  const aroma = makeSkin('Aroma', 'Picnic Times', {
    skinId: 'char_446_aroma@epoque#54',
    howToObtain: '[CN] 2026 7th Anniversary Login Event',
    globalReleaseAt: Date.parse('2026-10-20T11:00:00.000Z') / 1000,
  });
  const spot = makeSkin('Spot', 'Professional', {
    skinId: 'char_284_spot@boc#3',
    howToObtain: 'Event exchange',
    globalReleaseAt: Date.parse('2021-10-30T11:00:00.000Z') / 1000,
  });
  const futureSkin = makeSkin('Alanna', 'Red Rally', {
    skinId: 'char_4178_alanna@race#3',
    howToObtain: '[CN] Login Event',
    sourceRegion: 'CN',
  });
  const confirmedEvent = makeEvent('[Celebration] Critical Phase Transition', {
    dateRange: '2026/10/14–2026/10/28',
    note: null,
    startAt: '2026-10-14T15:00:00.000Z',
    endAt: '2026-10-28T11:00:00.000Z',
    shopEndAt: '2026-11-04T11:00:00.000Z',
    timingSource: 'https://www.arknights.global/news/4814',
  });
  const estimatedEvent = makeEvent('[Side Story] Future Estimate', {
    dateRange: '2026/10/14–2026/10/28',
    note: 'ESTIMATED Global date, not officially confirmed',
    startAt: '2026-10-14T15:00:00.000Z',
    endAt: '2026-10-28T11:00:00.000Z',
  }, { linkedSkinNames: ['Red Rally'] });

  const rewards: EventRewardCatalogue = {
    events: {
      '[Celebration] Critical Phase Transition': {
        groups: [{ kind: 'login', items: [{ kind: 'outfit', id: 'char_446_aroma@epoque#54', name: 'Aroma / Picnic Times' }] }],
      },
      '[Side Story] Future Estimate': {
        groups: [{ kind: 'login', items: [{ kind: 'outfit', id: 'char_4178_alanna@race#3', name: 'Alanna / Red Rally' }] }],
      },
    },
  };
  const stores: EventStoreCatalogue = {
    events: {
      '[Celebration] Critical Phase Transition': {
        stores: [{ name: 'Unlicensed Clinic', items: [{ type: 'skin', name: 'Professional' }] }],
      },
    },
  };

  const windows = getSkinWindows([aroma, spot, futureSkin], [confirmedEvent, estimatedEvent], {
    confirmed: { entries: [] },
    rotations: { entries: [] },
    eventRewards: rewards,
    eventStores: stores,
  });

  // Day 1: Spot exchange is live; Aroma has not unlocked yet; estimated Future Estimate is never live.
  assert.deepEqual(availableSkins([aroma, spot, futureSkin], windows, new Date('2026-10-15T00:00:00.000Z')).map(skinKey), ['Spot / Professional']);
  // Day 7: Aroma unlocks mid-event and leads Spot as a new release.
  assert.deepEqual(availableSkins([aroma, spot, futureSkin], windows, new Date('2026-10-20T11:00:00.000Z')).map(skinKey), [
    'Aroma / Picnic Times',
    'Spot / Professional',
  ]);
  // After Oct 28 stage/login close: Aroma is gone, Spot stays live through Nov 4 shopEndAt.
  assert.deepEqual(availableSkins([aroma, spot, futureSkin], windows, new Date('2026-10-28T11:00:00.000Z')).map(skinKey), ['Spot / Professional']);
  assert.deepEqual(availableSkins([aroma, spot, futureSkin], windows, new Date('2026-11-04T11:00:00.000Z')), []);
});

test('mid-event shop waves and regional server clocks transition live in the home carousel', () => {
  const wave1 = makeSkin('Vetochki', 'Scent of the Mist', { howToObtain: 'Outfit Store ( 18 Originite Prime )' });
  const wave2 = makeSkin('Qiubai', 'Courtesy', { howToObtain: 'Outfit Store ( 18 Originite Prime )' });
  const wulfenite = makeSkin('Wulfenite', 'Bouncing Rhythms', {
    skinId: 'char_4171_wulfen@marthe#14',
    howToObtain: '[CN] Positional Football Championship (Milestone Level 35 Reward)',
    globalReleaseAt: Date.parse('2026-11-30T15:00:00.000Z') / 1000,
  });
  const allSkins = [wave1, wave2, wulfenite];

  const baseWindows: SkinWindow[] = [
    {
      event: 'Positional Football Championship',
      kind: 'reward',
      label: 'Event reward',
      startAt: '2026-11-30T15:00:00.000Z',
      endAt: '2026-12-10T11:00:00.000Z',
      skinIds: ['Wulfenite / Bouncing Rhythms'],
      newRelease: true,
    },
  ];
  const regional: RegionalSchedules = {
    version: 1,
    servers: {
      en: {
        sources: {},
        events: {
          'Positional Football Championship': {
            startAt: '2026-11-23T15:00:00.000Z',
            endAt: '2026-12-07T11:00:00.000Z',
            shopEndAt: '2026-12-10T11:00:00.000Z',
            timingSource: 'https://www.arknights.global/news/5162',
            status: 'announced',
          },
        },
        skinReleases: {
          'Wulfenite / Bouncing Rhythms': { at: '2026-11-30T15:00:00.000Z', localName: 'Bouncing Rhythms', timingSource: 'https://example.test/en' },
        },
        skinWindows: [
          {
            event: 'Football', kind: 'shop', label: 'New outfits', newRelease: true, estimated: false,
            startAt: '2026-11-23T15:00:00.000Z', endAt: '2026-12-07T11:00:00.000Z',
            skinIds: ['Vetochki / Scent of the Mist'], source: 'https://www.arknights.global/news/5162',
          },
          {
            event: 'Football', kind: 'shop', label: 'Returning outfits', newRelease: false, estimated: false,
            startAt: '2026-11-30T15:00:00.000Z', endAt: '2026-12-07T11:00:00.000Z',
            skinIds: ['Qiubai / Courtesy'], source: 'https://www.arknights.global/news/5162',
          },
        ],
      },
      jp: {
        sources: {},
        events: {
          'Positional Football Championship': {
            startAt: '2026-11-23T07:00:00.000Z',
            endAt: '2026-12-06T19:00:00.000Z',
            shopEndAt: '2026-12-09T19:00:00.000Z',
            timingSource: 'https://www.arknights.jp/news/5160',
            status: 'announced',
          },
        },
        skinReleases: {
          'Wulfenite / Bouncing Rhythms': { at: '2026-11-30T07:00:00.000Z', localName: '躍動するリズム', timingSource: 'https://example.test/jp' },
        },
        skinWindows: [
          {
            event: 'Football JP', kind: 'shop', label: 'New outfits', newRelease: true, estimated: false,
            startAt: '2026-11-23T07:00:00.000Z', endAt: '2026-12-06T19:00:00.000Z',
            skinIds: ['Vetochki / Scent of the Mist'], source: 'https://www.arknights.jp/news/5160',
          },
          {
            event: 'Football JP', kind: 'shop', label: 'Returning outfits', newRelease: false, estimated: false,
            startAt: '2026-11-30T07:00:00.000Z', endAt: '2026-12-06T19:00:00.000Z',
            skinIds: ['Qiubai / Courtesy'], source: 'https://www.arknights.jp/news/5160',
          },
        ],
      },
    },
  };

  // Page served at 08:00Z on Nov 30: already unlocked on JP (07:00Z), still 7 hours before EN (15:00Z).
  const requestNow = Date.parse('2026-11-30T08:00:00.000Z');
  const enInitial = availableSkins(allSkins, regionalSkinWindows(baseWindows, regional.servers.en, 'en'), new Date(requestNow));
  assert.deepEqual(enInitial.map(skinKey), ['Vetochki / Scent of the Mist'], 'EN before 15:00Z shows only Wave 1');

  const schedule = buildHomeSkinSchedule(allSkins, baseWindows, regional, requestNow);
  assert.deepEqual(schedule.extraSkins.map(skinKey).sort(), ['Qiubai / Courtesy', 'Wulfenite / Bouncing Rhythms']);

  // On JP at 08:00Z, both Wulfenite and Wave 2 are already live!
  assert.deepEqual(selectHomeCarouselSkins(enInitial, schedule, 'jp', requestNow).map(skinKey), [
    'Wulfenite / Bouncing Rhythms',
    'Vetochki / Scent of the Mist',
    'Qiubai / Courtesy',
  ]);
  // On EN, still only Wave 1 at 14:59:59Z, then Wulfenite + Wave 2 appear at 15:00:00Z!
  assert.deepEqual(selectHomeCarouselSkins(enInitial, schedule, 'en', Date.parse('2026-11-30T14:59:59.000Z')).map(skinKey), [
    'Vetochki / Scent of the Mist',
  ]);
  assert.deepEqual(selectHomeCarouselSkins(enInitial, schedule, 'en', Date.parse('2026-11-30T15:00:00.000Z')).map(skinKey), [
    'Wulfenite / Bouncing Rhythms',
    'Vetochki / Scent of the Mist',
    'Qiubai / Courtesy',
  ]);
  // On Dec 6 19:00Z, JP shop waves close while Wulfenite remains claimable until Dec 9 19:00Z.
  assert.deepEqual(selectHomeCarouselSkins(enInitial, schedule, 'jp', Date.parse('2026-12-06T19:00:00.000Z')).map(skinKey), [
    'Wulfenite / Bouncing Rhythms',
  ]);
  assert.deepEqual(selectHomeCarouselSkins(enInitial, schedule, 'jp', Date.parse('2026-12-09T19:00:00.000Z')), []);
});

test('legacy estimated reward windows upgrade cleanly via regionalSkinWindows when regional event and skinRelease exist', () => {
  const legacy: SkinWindow[] = [{
    event: 'Positional Football Championship',
    kind: 'reward',
    label: 'Expected release',
    startAt: '2026-11-23T15:00:00.000Z',
    endAt: '2026-12-07T11:00:00.000Z',
    skinIds: ['Wulfenite / Bouncing Rhythms'],
    estimated: true,
    newRelease: false,
  }];
  const regional = regionalData as unknown as RegionalSchedules;
  const en = regionalSkinWindows(legacy, regional.servers.en, 'en');
  assert.equal(en[0].estimated, false);
  assert.equal(en[0].newRelease, true);
  assert.equal(en[0].startAt, '2026-11-30T15:00:00.000Z');
  assert.equal(en[0].endAt, '2026-12-10T11:00:00.000Z');

  const jp = regionalSkinWindows(en, regional.servers.jp, 'jp');
  assert.equal(jp[0].estimated, false);
  assert.equal(jp[0].startAt, '2026-11-30T07:00:00.000Z');
  assert.equal(jp[0].endAt, '2026-12-09T19:00:00.000Z');
});

test('real hydrated catalogue exports Wulfenite mid-event reward window and home finalize strips skinReleases', () => {
  const catalogue = skins as Skin[];
  const windows = getSkinWindows(catalogue, getAllEvents(), {
    confirmed,
    rotations,
    eventRewards: eventRewards as unknown as EventRewardCatalogue,
    eventStores: eventStores as unknown as EventStoreCatalogue,
  });
  const wulfeniteWindow = windows.find(w => w.skinIds.includes('Wulfenite / Bouncing Rhythms') && !w.estimated);
  assert.ok(wulfeniteWindow, 'Wulfenite / Bouncing Rhythms must have a confirmed window in the exported catalogue');
  assert.equal(wulfeniteWindow.kind, 'reward');
  assert.equal(wulfeniteWindow.startAt, '2026-11-30T15:00:00.000Z');
  assert.equal(wulfeniteWindow.endAt, '2026-12-10T11:00:00.000Z');
  assert.equal(wulfeniteWindow.newRelease, true);

  const enWindows = regionalSkinWindows(windows, (regionalData as unknown as RegionalSchedules).servers.en, 'en');
  assert.equal(availableSkins(catalogue, enWindows, new Date('2026-11-29T12:00:00.000Z')).some(s => skinKey(s) === 'Wulfenite / Bouncing Rhythms'), false);
  assert.equal(availableSkins(catalogue, enWindows, new Date('2026-12-07T06:35:00.000Z')).some(s => skinKey(s) === 'Wulfenite / Bouncing Rhythms'), true);
  assert.equal(availableSkins(catalogue, enWindows, new Date('2026-12-10T11:00:00.000Z')).some(s => skinKey(s) === 'Wulfenite / Bouncing Rhythms'), false);

  const home = fs.readFileSync('pages/index.tsx', 'utf8');
  assert.match(home, /const \{ skinReleases: _skinReleases, skinWindows: _skinWindows, \.\.\.restSchedule \} = schedule;/);
});
