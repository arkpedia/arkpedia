import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { recordEditorialKey, sponsorEditorialMessages, type RecordEditorialFeature } from '../../lib/i18n/recordEditorialText';
import { SiteTextContext } from '../../lib/i18n/useSiteText';
import { useRecordEditorialText } from '../../lib/i18n/useRecordEditorialText';
import type { SponsorCampaign } from '../../lib/sponsors/campaigns';
import type { SiteMessage } from '../../lib/i18n/catalogues';

const campaign: SponsorCampaign = {
  id: 'fixture-campaign', sponsor: 'Fixture sponsor', status: 'active', url: '/about', startAt: null, endAt: null,
  image: '/advertisements/fixture/fixture.webp', width: 320, height: 100, alt: 'Page artwork',
  placements: ['home', 'header'],
  mainArtwork: { image: '/advertisements/fixture/fixture-home.webp', width: 320, height: 100, alt: 'Homepage artwork' },
  mobileArtwork: { image: '/advertisements/fixture/fixture-phone.webp', width: 320, height: 100, alt: 'Mobile artwork' },
};

test('the release builder registers all five editorial categories with the reader addresses', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'arkpedia-record-editorial-'));
  try {
    const data = path.join(root, 'data');
    mkdirSync(data);
    const write = (name: string, value: unknown) => writeFileSync(path.join(data, `${name}.json`), JSON.stringify(value));
    write('community-projects', { projects: [{ id: 'fixture-project', category: 'Tools', description: 'Project description', action: 'Visit project' }] });
    write('stage-guesser', { stages: [{ slug: 'fixture-stage', reason: 'Stage reason' }] });
    write('event-rewards', { events: { 'Fixture event': { groups: [{ tickets: { 'Fixture ticket': { description: 'Ticket description', note: 'Ticket note' } } }] } } });
    write('event-announcements', { events: { 'Fixture notice': { tickets: { 'Second ticket': { description: 'Event ticket description' } } } } });
    write('dps-enemy-presets', [{ levels: [{ defenseNote: 'Defense note' }, { defenseNote: 'Defense note' }] }]);
    write('sponsor-campaigns', { version: 1, campaigns: [campaign, { ...campaign, id: 'draft', status: 'draft' }] });

    execFileSync(process.execPath, ['--import', path.resolve('node_modules/tsx/dist/loader.mjs'), path.resolve('scripts/build/build-record-editorial-text.ts')], { cwd: root });
    const file = path.join(root, 'public/editorial-record-text.json');
    const rows = JSON.parse(readFileSync(file, 'utf8')) as SiteMessage[];
    const fields: [RecordEditorialFeature, string, string, string][] = [
      ['record-projects', 'fixture-project', 'category', 'Tools'],
      ['record-projects', 'fixture-project', 'description', 'Project description'],
      ['record-projects', 'fixture-project', 'action', 'Visit project'],
      ['record-stage-guesser', 'fixture-stage', 'reason', 'Stage reason'],
      ['record-selectors', 'Fixture ticket', 'description', 'Ticket description'],
      ['record-selectors', 'Fixture ticket', 'note', 'Ticket note'],
      ['record-selectors', 'Second ticket', 'description', 'Event ticket description'],
      ['record-dps', 'defenses', 'note', 'Defense note'],
      ['record-sponsors', campaign.id, 'alt', campaign.alt],
      ['record-sponsors', campaign.id, 'alt', campaign.mainArtwork!.alt],
      ['record-sponsors', campaign.id, 'alt', campaign.mobileArtwork!.alt],
    ];
    for (const [feature, id, field, english] of fields) {
      assert.equal(rows.find(row => row.key === recordEditorialKey(feature, id, field, english))?.english, english);
    }
    assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
    assert.equal(rows.filter(row => row.feature === 'record-sponsors').length, 3);
    assert.equal(rows.filter(row => row.feature === 'record-dps').length, 1);
  } finally { rmSync(root, { recursive: true }); }
});

test('a warm translation only applies beside the exact English and an eligible sponsor', () => {
  const source = 'Original copy';
  const pack = { [recordEditorialKey('record-projects', 'project', 'description', source)]: 'Sample localized copy' };
  function Copy({ english }: { english: string }) {
    const line = useRecordEditorialText('record-projects')('project', 'description', english);
    return createElement('p', { lang: line.lang }, line.text);
  }
  function render(english: string) {
    return renderToStaticMarkup(createElement(SiteTextContext.Provider, { value: { lang: 'ja', pack } }, createElement(Copy, { english })));
  }
  assert.equal(render(source), '<p lang="ja">Sample localized copy</p>');
  assert.equal(render('Edited copy'), '<p lang="en">Edited copy</p>');
  const edited = { ...campaign, alt: 'New campaign artwork' };
  assert.equal(sponsorEditorialMessages([edited])[0].key, recordEditorialKey('record-sponsors', campaign.id, 'alt', edited.alt));
  assert.equal(sponsorEditorialMessages([{ ...edited, status: 'draft' }]).length, 0);
});
