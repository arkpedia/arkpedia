import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { getAllHeadhuntingBanners } from '../../lib/gacha/headhuntingBannerData';
import bundledBanners from '../../data/headhunting_banners.json';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';

// Both an unlinked Featured banner and a special banner use the localization gap;
// the special banner withholds its CN lineup until Global confirms it.
const jointRecord = (bundledBanners as HeadhuntingBanner[]).find(b => b.name === '[jo] Joint Operation 23')!;
const cnOnly: HeadhuntingBanner = { ...jointRecord, name: 'A CN-only featured banner', pull_type: 'featured' };
import { resolveGachaSimulatorBanners } from '../../lib/gacha/gachaBannerWindows';
import { resolveReleasedSchedule } from '../../lib/schedule/releasedServer';
import { bannerTimingParts } from '../../lib/gacha/bannerTimingLabel';
import { parseBannerWindow } from '../../lib/gacha/realGachaBanners';
import { currentPullBannerLinks } from '../../lib/schedule/eventRows';
import { getAllEvents } from '../../lib/schedule/schedule';
import { getEventCalendar, PREDICTED_GAP_DAYS } from '../../lib/home/frontPageContent';

/** A CN range moved by the localization gap the records measure, as the forecast writes it. */
const projected = (cnRange: string | null) => cnRange!.split('–').map(day => new Date(Date.parse(`${day.replaceAll('/', '-')}T00:00:00Z`) + PREDICTED_GAP_DAYS * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '/')).join('–');
import { getPullSchedule } from '../../lib/pulls/schedule';

test('a newly imported CN limited banner reaches the planner with the simulator forecast', () => {
  const fresh: HeadhuntingBanner = {
    name: '[Celebration] Cinders of Snow', category: 'limited', year: 2026,
    global_date: null, cn_date: '2026/11/01–2026/11/15', linked_event: null,
    pull_type: 'limited', cnPoolId: 'LIMITED_79_0_1',
    six_stars: ['Talulah', 'Тоска'], five_stars: ['Ольга'],
  };
  const [simulated] = resolveGachaSimulatorBanners([fresh], [], []);
  const [planned] = getPullSchedule([fresh]);
  assert.ok(planned, 'an unlinked CN-only banner must not disappear from the planner');
  assert.equal(`${planned.start}–${planned.end}`.replaceAll('-', '/'), simulated.global_date);
  assert.equal(planned.datesEstimated, true);
  assert.deepEqual(planned.sixStars, fresh.six_stars);
  assert.equal(planned.poolId, fresh.cnPoolId);
  assert.equal(fresh.global_date, null, 'the source remains unconfirmed');
});

test('simulator follows calendar forecasts and keeps confirmed Global dates', () => {
  const calendar = getEventCalendar();
  const source = getAllHeadhuntingBanners();
  const persona = source.find(b => b.name.includes('Persona 3 Reload'))!;
  const confirmed = source.find(b => b.name === 'Kernel #62 (Global)')!;
  const event = calendar.find(row => row.name === persona.linked_event)!;
  const resolved = resolveGachaSimulatorBanners([persona, confirmed, cnOnly, jointRecord], getAllEvents(), calendar);

  assert.deepEqual(resolved.map(b => b.name).filter(name => name !== jointRecord.name), [persona.name, cnOnly.name, confirmed.name]);
  assert.equal(resolved.find(b => b.name === persona.name)?.global_date, event.dateRange);
  const [planner] = getPullSchedule([persona]);
  assert.equal(planner.startAt, event.start.toISOString());
  assert.equal(planner.endAt, event.end.toISOString());
  assert.equal(planner.releaseTiming, 'cn-estimate');
  assert.equal(resolved.find(b => b.name === persona.name)?.global_date_estimated, true);
  assert.equal(resolved.find(b => b.name === cnOnly.name)?.global_date, projected(cnOnly.cn_date));
  assert.equal(resolved.find(b => b.name === cnOnly.name)?.global_date_estimated, true);
  // The Joint Operation returns as a forecast with no CN operators.
  assert.equal(resolved.find(b => b.name === jointRecord.name)?.global_date, projected(jointRecord.cn_date));
  assert.deepEqual(resolved.find(b => b.name === jointRecord.name)?.six_stars, []);
  assert.equal(resolved.find(b => b.name === jointRecord.name)?.global_date_estimated ?? false, true);
  assert.equal(source.some(b => b.name === jointRecord.name), true);
  assert.equal(resolved.find(b => b.name === confirmed.name)?.global_date, confirmed.global_date);
  assert.equal(resolved.find(b => b.name === confirmed.name)?.global_date_estimated, false);
  assert.equal(source.find(b => b.name === persona.name)?.global_date, null);
});

test('a shared CN window follows a shorter forecast without changing separate pools or Global dates', () => {
  const source = getAllHeadhuntingBanners().find(b => b.name.includes('Persona 3 Reload'))!;
  const events = getAllEvents();
  const calendar = getEventCalendar().map(row => row.name === source.linked_event
    ? { ...row, dateRange: '2027/02/19–2027/03/04', isPredicted: true } : row);
  const resolve = (changes: Partial<HeadhuntingBanner>) =>
    resolveGachaSimulatorBanners([{ ...source, ...changes }], events, calendar)[0].global_date;
  assert.equal(resolve({}), '2027/02/19–2027/03/04');
  assert.equal(resolve({ cn_date: '2026/09/04–2026/09/11' }), '2027/02/19–2027/02/26');
  assert.equal(resolve({ cn_date: '2026/09/05–2026/09/19' }), '2027/02/20–2027/03/06');
  const global_date = '2027/02/22–2027/03/08';
  assert.equal(resolve({ global_date, globalPoolId: 'LINKAGE_EN' }), global_date);
  for (const globalScheduleStatus of ['datamined', 'announced'] as const) {
    assert.equal(resolve({ global_date, globalScheduleStatus }), global_date);
  }
});

test('a moved calendar forecast changes the simulator order', () => {
  const calendar = getEventCalendar();
  const source = getAllHeadhuntingBanners();
  const persona = source.find(b => b.name.includes('Persona 3 Reload'))!;
  const moved = calendar.map(row => row.name === persona.linked_event
    ? { ...row, dateRange: '2027/01/01–2027/01/30' } : row);
  const resolved = resolveGachaSimulatorBanners([persona, cnOnly], getAllEvents(), moved);
  assert.deepEqual(resolved.map(b => b.name), [cnOnly.name, persona.name]);
  assert.equal(resolved.find(b => b.name === persona.name)?.global_date, '2027/01/01–2027/01/15');
});

test('older exports use only their own calendar evidence, keep regional and sourced dates, and expire links at reset', () => {
  const source = getAllHeadhuntingBanners().find(b => b.name.includes('Persona 3 Reload'))!;
  const event = getAllEvents().find(e => e.name === source.linked_event)!;
  const [planner] = getPullSchedule([source]);
  const old = { ...planner, end: '2027-03-05', endAt: '2027-03-05T11:00:00.000Z', days: 14 };
  const link = { name: source.name, end: Date.parse('2027-03-05T23:59:59Z') };
  const key = source.name.toLowerCase();
  const end = Date.parse('2027-03-04T11:00:00.000Z');
  const row = { name: event.name, poster: null, isPredicted: true, dateRange: '2027/02/19–2027/03/04',
    start: Date.parse(old.startAt!), end, pullBanner: link, featuredOperators: [] };
  const schedule = { events: [event], eventRows: [row], pullBanners: { [key]: link }, __contentTables: { headhunting_banners: [source] } };
  const corrected = resolveReleasedSchedule(schedule, [old]);
  assert.deepEqual(corrected.scheduledBanners, [planner]);
  const [simulator] = corrected.banners;
  assert.equal(parseBannerWindow(simulator)?.end.toISOString(), planner.endAt);
  assert.equal(bannerTimingParts(simulator).kind, planner.releaseTiming);
  assert.equal(simulator.five_stars, source.five_stars);
  assert.equal(source.global_date, null);
  const legacy = { ...source, global_date_estimated: true, global_date: '2027/02/19–2027/03/05' };
  for (const protectedBanner of [{ ...legacy, timingServer: 'kr' as const }, { ...legacy, globalScheduleStatus: 'datamined' as const },
    { ...legacy, globalScheduleStatus: 'announced' as const }, { ...legacy, globalForecastWithdrawn: true }]) {
    const page = { ...schedule, __contentTables: { headhunting_banners: [protectedBanner] } };
    assert.equal(resolveReleasedSchedule(page, [old]).banners[0], protectedBanner);
  }
  const regional = { ...old, server: 'jp' as const };
  assert.equal(resolveReleasedSchedule(schedule, [regional]).scheduledBanners[0], regional);
  assert.equal(currentPullBannerLinks(corrected.pullBanners, undefined, end - 1)[key], source.name);
  assert.deepEqual(currentPullBannerLinks(corrected.pullBanners, undefined, end), {});
  assert.equal(corrected.eventRows[0].pullBanner?.end, end);
  assert.equal(schedule.eventRows[0].pullBanner.end, Date.parse('2027-03-05T23:59:59Z'));
});

test('all dated simulator entries share the planner’s timing evidence and exact window', () => {
  const source = getAllHeadhuntingBanners();
  const planned = new Map(getPullSchedule(source).map(b => [b.name, b]));
  for (const banner of resolveGachaSimulatorBanners(source)) {
    if (!banner.global_date) continue;
    const window = parseBannerWindow(banner);
    if (!window) continue;
    const plan = planned.get(banner.name);
    assert.ok(plan, banner.name);
    assert.equal(bannerTimingParts(banner).kind, plan.releaseTiming, banner.name);
    assert.equal(window.start.toISOString(), plan.startAt, banner.name);
    assert.equal(window.end.toISOString(), plan.endAt, banner.name);
  }
});

/* The request-time half of withContentPage. A finalize hook runs on every request
   against the release's props, so the only records it may read are those props: the
   /gacha one re-estimated banner dates from the deployment's bundled banners and
   calendar, which lagged the release it was finalizing (411 banners to its 412). The
   estimate belongs in getStaticProps, which the content export runs on the release. */
const DEPLOYMENT_RECORDS = /\b(?:getCanonicalSchedule|resolveScheduleBanners|getAllHeadhuntingBanners|getBannersSortedByDate|resolveGachaSimulatorBanners|getAllEvents|getEventCalendar|loadGameEvents)\s*\(/;

function finalizeHooks(file: string): string[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const functions = new Map<string, ts.Node>();
  const hooks: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'withContentPage') {
      const options = node.arguments[2];
      const finalize = options && ts.isObjectLiteralExpression(options)
        ? options.properties.find(p => p.name && ts.isIdentifier(p.name) && p.name.text === 'finalize') : undefined;
      if (finalize && ts.isPropertyAssignment(finalize)) hooks.push(finalize.initializer.getText(source));
      if (finalize && ts.isShorthandPropertyAssignment(finalize)) hooks.push(finalize.name.text);
    }
    node.forEachChild(visit);
  };
  visit(source);
  return hooks.map(hook => functions.get(hook)?.getText(source) ?? hook);
}

test('a page\'s request-time finalize reads only the release\'s props, never the deployment\'s banners or calendar', () => {
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []);
  const hooks = walk('pages').flatMap(file => finalizeHooks(file).map(body => ({ file, body })));
  // Not vacuous: the home page's hook is found, through its function name.
  assert.ok(hooks.some(hook => hook.file === path.join('pages', 'index.tsx') && hook.body.includes('async function finalizeHome')));
  const offenders = hooks.filter(hook => DEPLOYMENT_RECORDS.test(hook.body)).map(hook => `${hook.file}: ${hook.body.match(DEPLOYMENT_RECORDS)![0]}`);
  assert.deepEqual(offenders, []);
});
