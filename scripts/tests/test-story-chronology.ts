import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { StoryStats } from '../../lib/story/nativeStory';
import { mapEvents } from '../../lib/story/terraChronology';

test('each dated scene points to the exact matching reader index and an explicit source', {
  skip: !fs.existsSync('public/story-reader/chronology.json') && 'Older content releases have no timeline',
}, () => {
  const events = mapEvents(JSON.parse(fs.readFileSync('public/story-reader/chronology.json', 'utf8')));
  assert.ok(events.length);
  let year = 0;
  for (const item of events) {
    assert.match(item.date, /^\d{4}(-\d\d){0,2}$/);
    assert.ok(+item.date.slice(0, 4) >= year);
    year = +item.date.slice(0, 4);
    assert.ok(Number.isFinite(item.x) && Number.isFinite(item.y), item.place);
    if (item.approx) assert.ok(item.dating, item.place);
    if (item.ship) assert.ok(item.ship.source && Number.isFinite(item.ship.x) && Number.isFinite(item.ship.y));
    const meta: StoryStats = JSON.parse(fs.readFileSync(`public/story-reader/${item.story}.json`, 'utf8'));
    // Opening videos and missing sections create gaps in numeric part IDs.
    const section = meta.sections.find(part => part.index === item.part);
    assert.ok(section, item.story);
    const source = new URL(item.source);
    if (source.host === 'github.com') assert.ok(source.pathname.endsWith('/' + section.path + '.txt'), item.story);
    else assert.equal(source.host, 'arknights.wiki.gg');
  }
});

test('cities in the same country have distinct sites and no landship is inferred', () => {
  const base = { date: '', story: '', part: 0, description: '', source: '' };
  const [caladon, londinium, fels, wolumonde, trimounts, columbia] = mapEvents([
    { ...base, place: 'Caladon', region: 'victoria' }, { ...base, place: 'Londinium', region: 'victoria' },
    { ...base, place: 'Fels', region: 'leithania' }, { ...base, place: 'Wolumonde', region: 'leithania' },
    { ...base, place: 'Trimounts', region: 'columbia' }, { ...base, place: 'Columbia', region: 'columbia' },
  ]);
  assert.notEqual(caladon.y, londinium.y);
  assert.ok(fels.y < wolumonde.y);
  assert.notEqual(trimounts.x, columbia.x);
  assert.ok([caladon, londinium, fels, wolumonde, trimounts, columbia].every(stop => !stop.ship));
});
