import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useTechniqueText } from '../../components/techniques/useTechniqueText';
import { currentTechniqueText, TECHNIQUE_TEXT } from '../../lib/techniques/techniqueText';
import { currentRecordText } from '../../lib/i18n/shippedSiteText';
import { offlineEditorialId, recordEditorialMessage, packEditorialId, recordEditorialKey, sponsorEditorialMessages, webEditorialId, type RecordEditorialFeature } from '../../lib/i18n/recordEditorialText';
import { SiteTextContext } from '../../lib/i18n/useSiteText';
import { useRecordEditorialText } from '../../lib/i18n/useRecordEditorialText';
import { countryLabels } from '../../lib/i18n/useCountryLabel';
import type { SponsorCampaign } from '../../lib/sponsors/campaigns';
import type { SiteMessage } from '../../lib/i18n/catalogues';

const campaign: SponsorCampaign = {
  id: 'fixture-campaign', sponsor: 'Fixture sponsor', status: 'active', url: '/about', startAt: null, endAt: null,
  image: '/advertisements/fixture/fixture.webp', width: 320, height: 100, alt: 'Page artwork',
  placements: ['home', 'header'],
  mainArtwork: { image: '/advertisements/fixture/fixture-home.webp', width: 320, height: 100, alt: 'Homepage artwork' },
  mobileArtwork: { image: '/advertisements/fixture/fixture-phone.webp', width: 320, height: 100, alt: 'Mobile artwork' },
};

test('the release builder registers all editorial categories with the reader addresses', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'arkpedia-record-editorial-'));
  try {
    const data = path.join(root, 'data');
    mkdirSync(data);
    const write = (name: string, value: unknown) => writeFileSync(path.join(data, `${name}.json`), JSON.stringify(value));
    const offline = { name: 'Fixture convention', country: 'Japan', lat: 35, lng: 139, startTime: '2026-12-10T00:00:00Z', url: 'https://example.com/event' };
    const web = { name: 'Fixture web event', url: 'https://example.com/web', start: '2026-12-10', end: '2026-12-11' };
    write('community-offline-events', { events: [offline] });
    write('community-web-events', [web]);
    write('community-projects', { projects: [{ id: 'fixture-project', category: 'Tools', description: 'Project description', action: 'Visit project' }] });
    write('stage-guesser', { stages: [{ slug: 'fixture-stage', reason: 'Stage reason' }] });
    const publishedSource = 'https://example.com/official-notice';
    const reviewedSource = 'https://example.com/editorial-preview';
    write('event-rewards', { events: { 'Fixture event': { groups: [{
      source: publishedSource, packs: [{ name: 'Fixture pack', notes: ['Pack note'] }],
      tickets: { 'Fixture ticket': { description: 'Ticket description', note: 'Ticket note' } },
    }] } } });
    write('event-announcements', { events: { 'Fixture notice': {
      groups: [{ source: reviewedSource, packs: [{ name: 'Fixture pack', notes: ['Pack note'] }] }],
      tickets: { 'Second ticket': { description: 'Event ticket description' } },
    } } });
    write('dps-enemy-presets', [{ levels: [{ defenseNote: 'Defense note' }, { defenseNote: 'Defense note' }] }]);
    write('sponsor-campaigns', { version: 1, campaigns: [campaign, { ...campaign, id: 'draft', status: 'draft' }] });

    execFileSync(process.execPath, ['--import', path.resolve('node_modules/tsx/dist/loader.mjs'), path.resolve('scripts/build/build-record-editorial-text.ts')],
      // The technique groups are built by the app's own code, which imports through the app's path aliases.
      { cwd: root, env: { ...process.env, TSX_TSCONFIG_PATH: path.resolve('tsconfig.json') } });
    const file = path.join(root, 'public/editorial-record-text.json');
    const rows = JSON.parse(readFileSync(file, 'utf8')) as SiteMessage[];
    const fields: [RecordEditorialFeature, string, string, string][] = [
      ['record-community-events', offlineEditorialId(offline), 'title', offline.name],
      ['record-community-events', webEditorialId(web.url), 'title', web.name],
      ['record-projects', 'fixture-project', 'category', 'Tools'],
      ['record-projects', 'fixture-project', 'description', 'Project description'],
      ['record-projects', 'fixture-project', 'action', 'Visit project'],
      ['record-stage-guesser', 'fixture-stage', 'reason', 'Stage reason'],
      ['record-selectors', 'Fixture ticket', 'description', 'Ticket description'],
      ['record-selectors', 'Fixture ticket', 'note', 'Ticket note'],
      ['record-pack-notes', packEditorialId('Fixture pack', reviewedSource), 'note', 'Pack note'],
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
    assert.ok(!rows.some(row => row.key === recordEditorialKey('record-pack-notes', packEditorialId('Fixture pack', publishedSource), 'note', 'Pack note')));
  } finally { rmSync(root, { recursive: true }); }
});

test('a published technique page and the Admin catalogue agree on updated definitions until the next content release', () => {
  function Definition({ name, source, field }: { name: string; source: string; field: 'definition' | 'umbrella' }) {
    const line = useTechniqueText()[field](name, source);
    return createElement('p', { lang: line.lang }, line.text);
  }
  const records = JSON.parse(readFileSync('lib/i18n/record-drafts/sources.json', 'utf8'));
  for (const [name, { field, previous, current }] of Object.entries(TECHNIQUE_TEXT)) {
    const [old] = recordEditorialMessage('record-techniques', name, field, previous);
    const [fresh] = recordEditorialMessage('record-techniques', name, field, current);
    assert.equal(records[fresh.key], current);
    assert.ok(!Object.hasOwn(records, old.key));
    const pack = { [fresh.key]: 'localized', [old.key]: 'out of date' };
    const render = (source: string) => renderToStaticMarkup(createElement(SiteTextContext.Provider, {
      value: { lang: 'ja', pack },
    }, createElement(Definition, { name, source, field })));
    assert.equal(render(previous), '<p lang="ja">localized</p>');
    assert.equal(render(current), '<p lang="ja">localized</p>');
    assert.equal(render('Later revision'), '<p lang="en">Later revision</p>');
    assert.equal(currentTechniqueText('Other', field, previous), previous);
    assert.equal(currentTechniqueText(name, field === 'umbrella' ? 'definition' : 'umbrella', previous), previous);
    assert.deepEqual(currentRecordText([old]), [fresh]);
    assert.deepEqual(currentRecordText([fresh, old]), [fresh]);
    assert.deepEqual(currentRecordText([old, fresh]), [fresh]);
    const other = [{ ...old, feature: 'record-projects' }, { ...old, hash: 'stale' }, { ...old, english: 'Other text' }];
    assert.deepEqual(currentRecordText(other), other);
  }
  assert.match(TECHNIQUE_TEXT.Levitate.current, /Weight is greater than 3/);
  assert.match(TECHNIQUE_TEXT['Elemental Damage'].current, /1000 buildup on normal and Elite enemies, or 2000 on bosses/);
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

test('country labels use the viewer locale while retaining free-text fallback and English source', () => {
  assert.equal(countryLabels('en-GB')('USA'), 'USA');
  assert.equal(countryLabels('ja')('Japan'), '日本');
  assert.equal(countryLabels('fr')('DE'), 'Allemagne');
  assert.equal(countryLabels('fr')('South Korea'), new Intl.DisplayNames('fr', { type: 'region' }).of('KR'));
  assert.equal(countryLabels('ja')('Unmapped place'), 'Unmapped place');
  assert.equal(countryLabels('ja')('constructor'), 'constructor');
  assert.equal(countryLabels('ja')('ZZ'), 'ZZ');
  assert.equal(countryLabels('not_a_locale')('Japan'), 'Japan');
});
