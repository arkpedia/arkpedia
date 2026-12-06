import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertEventSkinReleaseInvariants, findEventSkinReleaseIssues } from './event-skin-invariants.mjs';
import { findSkinReleaseHygieneIssues, isNonEventReleaseName } from '../../lib/schedule/skinMatchCore.mjs';

const CCB = 'Contingency Contract Obliteration';
const SIDE_STORY = '[Side Story] Later Event';
const SCENE_SKIN = {
  model: 'Scene',
  name: 'Unseen Terrain',
  skinId: 'char_336_folivo@wild#11',
  release: `[CN] ${CCB}`,
  howToObtain: 'Crystallization Sanctuary ( 2000 Crystal Contract Bounty )',
};
const GLADIIA_SKIN = {
  model: 'Gladiia',
  name: 'I Am the Tides',
  skinId: 'char_474_glady@epoque#1',
  release: '[Side Story] Stultifera Navis',
  howToObtain: 'Outfit Store ( 18 Originite Prime )',
};
const LEGACY_SKIN = {
  model: 'Siege',
  name: 'Legacy',
  skinId: 'char_112_siege@test#1',
  release: 'Contingency Contract event',
  howToObtain: 'Certificate Store ( 40 Distinction Certificate or 400 Universal Certificate )',
};

function validReleaseFixture() {
  return {
    skins: [SCENE_SKIN, GLADIIA_SKIN, LEGACY_SKIN],
    events: [
      { name: 'Contingency Contract' },
      { name: '[Side Story] Stultifera Navis' },
      {
        name: CCB,
        rewards: [{ name: 'Crystallization Sanctuary', items: [{ type: 'skin', name: 'Unseen Terrain' }] }],
      },
      {
        name: SIDE_STORY,
        // Returning old skin in a later Side Story store must not false-positive.
        rewards: [{ name: 'Event Exchange', items: [{ type: 'skin', name: 'Legacy' }] }],
      },
    ],
    eventStores: { events: {} },
    eventRewards: { events: {} },
    confirmedWindows: { entries: [] },
    scheduleEvents: [
      { name: 'Contingency Contract', linkedSkinNames: ['Legacy'] },
      { name: '[Side Story] Stultifera Navis', linkedSkinNames: ['I Am the Tides'] },
      { name: CCB, linkedSkinNames: ['I Am the Tides', 'Unseen Terrain'] },
      { name: SIDE_STORY, linkedSkinNames: [] },
    ],
    eventPages: new Map([
      ['Contingency Contract', { path: 'pages/events/Contingency Contract.json', skins: [LEGACY_SKIN] }],
      ['[Side Story] Stultifera Navis', { path: 'pages/events/[Side Story] Stultifera Navis.json', skins: [GLADIIA_SKIN] }],
      [CCB, { path: `pages/events/${CCB}.json`, skins: [GLADIIA_SKIN, SCENE_SKIN] }],
      [SIDE_STORY, { path: `pages/events/${SIDE_STORY}.json`, skins: [] }],
    ]),
  };
}

test('clean fixture with CCB debut reward and returning Side Story store skin passes all invariants', () => {
  assert.deepEqual(findEventSkinReleaseIssues(validReleaseFixture()), []);
  assert.doesNotThrow(() => assertEventSkinReleaseInvariants(validReleaseFixture()));
});

test('a future CCB store listing a returning earlier-CCB Crystallization Sanctuary skin does not false-positive, while blank/sanctuary releases still fail', () => {
  const ccbNext = 'Contingency Contract Season Six';
  const withReturningCc = validReleaseFixture();
  withReturningCc.events.push({
    name: ccbNext,
    rewards: [{ name: 'Crystallization Sanctuary', items: [{ type: 'skin', name: 'Unseen Terrain' }] }],
  });
  withReturningCc.scheduleEvents.push({ name: ccbNext, linkedSkinNames: [] });
  withReturningCc.eventPages.set(ccbNext, { path: `pages/events/${ccbNext}.json`, skins: [] });
  assert.deepEqual(findEventSkinReleaseIssues(withReturningCc), []);

  for (const badRelease of ['Crystallization Sanctuary', null, '']) {
    const broken = validReleaseFixture();
    broken.skins = broken.skins.map(skin => (
      skin.name === 'Unseen Terrain' ? { ...skin, release: badRelease } : skin
    ));
    broken.scheduleEvents = broken.scheduleEvents.map(event => (
      event.name === CCB ? { ...event, linkedSkinNames: ['I Am the Tides'] } : event
    ));
    broken.eventPages.set(CCB, { path: `pages/events/${CCB}.json`, skins: [GLADIIA_SKIN] });
    const issues = findEventSkinReleaseIssues(broken);
    assert.ok(issues.some(msg => msg.includes('debut reward skin Scene / Unseen Terrain (in "Crystallization Sanctuary") is missing from /schedule')), String(badRelease));
    assert.ok(issues.some(msg => msg.includes('debut reward skin Scene / Unseen Terrain (in "Crystallization Sanctuary") is missing from compiled event page')), String(badRelease));
  }
});

test('Invariant A rejects shop and sanctuary venue names in skin.release', () => {
  for (const bad of ['Crystallization Sanctuary', '[CN] Crystallization Sanctuary', 'Secret Sanctuary', 'Outfit Store', 'Outfit Store ( 18 Originite Prime )', 'Certificate Store', 'Record Restoration']) {
    assert.equal(isNonEventReleaseName(bad), true, bad);
  }
  for (const ok of ['Contingency Contract Obliteration', '[CN] Contingency Contract Obliteration', '[CN] 2026 April Fool Pack']) {
    assert.equal(isNonEventReleaseName(ok), false, ok);
  }

  const issues = findSkinReleaseHygieneIssues(
    [CCB, SIDE_STORY],
    [
      { ...SCENE_SKIN, release: 'Crystallization Sanctuary', howToObtain: 'Crystallization Sanctuary' },
      { model: 'Exusiai', name: 'Example Shop', release: 'Outfit Store', howToObtain: 'Outfit Store ( 18 Originite Prime )' },
      { model: 'Matterhorn', name: 'Example Secret', release: 'Secret Sanctuary', howToObtain: 'Secret Sanctuary ( 300 Contract Bounty )' },
    ],
  );
  assert.ok(issues.some(msg => msg.includes('Scene / Unseen Terrain') && msg.includes('store or sanctuary')));
  assert.ok(issues.some(msg => msg.includes('Scene / Unseen Terrain') && msg.includes('Contingency Contract event')));
  assert.ok(issues.some(msg => msg.includes('Exusiai / Example Shop') && msg.includes('store or sanctuary')));
  assert.ok(issues.some(msg => msg.includes('Matterhorn / Example Secret') && msg.includes('Secret Sanctuary')));
});

test('Invariant A rejects a Crystallization Sanctuary skin whose release fails to match a Contingency Contract event', () => {
  const issues = findSkinReleaseHygieneIssues(
    [CCB, SIDE_STORY],
    [{ ...SCENE_SKIN, release: SIDE_STORY }],
  );
  assert.equal(issues.length, 1);
  assert.match(issues[0], /Scene \/ Unseen Terrain.*Crystallization Sanctuary.*does not match any Contingency Contract event/);
});

test('Invariant B & C fail when a debut reward skin is dropped from /schedule or compiled event page', () => {
  const droppedFromBoth = validReleaseFixture();
  droppedFromBoth.scheduleEvents = droppedFromBoth.scheduleEvents.map(event => (
    event.name === CCB ? { ...event, linkedSkinNames: ['I Am the Tides'] } : event
  ));
  droppedFromBoth.eventPages.set(CCB, { path: `pages/events/${CCB}.json`, skins: [GLADIIA_SKIN] });

  const issues = findEventSkinReleaseIssues(droppedFromBoth);
  assert.ok(issues.some(msg => msg.includes('non-shop debut skin Scene / Unseen Terrain is missing from /schedule')));
  assert.ok(issues.some(msg => msg.includes('non-shop debut skin Scene / Unseen Terrain is missing from compiled event page')));
  assert.ok(issues.some(msg => msg.includes('debut reward skin Scene / Unseen Terrain (in "Crystallization Sanctuary") is missing from /schedule')));
  assert.ok(issues.some(msg => msg.includes('debut reward skin Scene / Unseen Terrain (in "Crystallization Sanctuary") is missing from compiled event page')));
  assert.throws(() => assertEventSkinReleaseInvariants(droppedFromBoth), /Event\/skin release invariant check failed/);
});

test('Invariant C fails when compiled /schedule linkedSkinNames and /events/<slug> skins diverge', () => {
  const diverged = validReleaseFixture();
  diverged.scheduleEvents = diverged.scheduleEvents.map(event => (
    event.name === CCB ? { ...event, linkedSkinNames: ['Unseen Terrain'] } : event
  ));
  const issues = findEventSkinReleaseIssues(diverged);
  assert.ok(issues.some(msg => msg.includes('/schedule linkedSkinNames') && msg.includes('diverge') && msg.includes('I Am the Tides')));
});

test('an explicit exhaustive reward confirmation governs non-shop debuts without false positives', () => {
  const governed = validReleaseFixture();
  governed.confirmedWindows = {
    entries: [{ event: CCB, kind: 'reward', inventoryComplete: true, skinIds: [] }],
  };
  governed.scheduleEvents = governed.scheduleEvents.map(event => (
    event.name === CCB ? { ...event, linkedSkinNames: ['I Am the Tides'] } : event
  ));
  governed.eventPages.set(CCB, { path: `pages/events/${CCB}.json`, skins: [GLADIIA_SKIN] });
  assert.deepEqual(findEventSkinReleaseIssues(governed), []);
});

test('validate-release.mjs refuses source/data/skins.json with a shop or sanctuary release name', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkpedia-skin-release-'));
  try {
    const assets = Object.fromEntries(
      ['image-assets', 'skin-assets', 'color-palette', 'voice-english', 'voice-japanese', 'voice-korean', 'voice-mandarin', 'voice-regional']
        .map(repo => [`arkpedia-${repo}`, 'a'.repeat(40)]),
    );
    fs.mkdirSync(path.join(root, 'release'));
    fs.mkdirSync(path.join(root, 'source/data'), { recursive: true });
    fs.writeFileSync(path.join(root, 'release/manifest.json'), JSON.stringify({
      schema: 2, release: 'b'.repeat(64), generator: 'c'.repeat(40), codeFingerprint: 'f'.repeat(64), assets, pages: {}, files: {},
    }));
    fs.writeFileSync(path.join(root, 'source/data/skins.json'), JSON.stringify([
      { ...SCENE_SKIN, release: 'Crystallization Sanctuary', howToObtain: 'Crystallization Sanctuary' },
    ]));
    const run = spawnSync(process.execPath, ['scripts/content/validate-release.mjs', root], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /Scene \/ Unseen Terrain has release "Crystallization Sanctuary", which names a store or sanctuary/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
