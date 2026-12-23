import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { materialServer, officialBanner, officialEvent } from '../../lib/i18n/officialMaterial';
import { globalNewsSite, hasEventNews, serverBannerPresentation, serverEventArticle, serverEventPresentation } from '../../lib/events/serverPresentation';
import type { RegionalSchedules, RegionalWindow } from '../../lib/time/regional';

const window = (rest: Partial<RegionalWindow>): RegionalWindow => ({ startAt: '2026-11-30T07:00:00.000Z', endAt: '2026-12-14T10:59:59.000Z', timingSource: '', ...rest });

test('a selected server can use its established Joint Operation campaign, preserving the number', () => {
  const name = '[jo] Joint Operation 22';
  const global = window({ poolId: 'NORM_EN_42_0_8', localName: 'Joint Operation', status: 'announced' });
  const japanese = window({ poolId: 'NORM_JP_42_0_8', localName: '連合作戦', status: 'announced',
    art: { url: 'https://ark-jp-static-online.yo-star.com/announce/images/jo.png', sha1: 'abc', path: 'regional-board-art/jp/jo.webp' } });
  assert.deepEqual(serverBannerPresentation(japanese, global, 'jp', name), { name: '連合作戦 #22', lang: 'ja', art: '/regional-board-art/jp/jo.webp' });
  assert.equal(serverBannerPresentation(global, global, 'en', name).name, undefined, 'the English view retains the existing numbered title');
  assert.equal(serverBannerPresentation({ ...japanese, poolId: 'NORM_JP_43_0_1' }, global, 'jp', name).art, undefined);
  assert.equal(serverBannerPresentation({ ...japanese, status: 'datamined' }, global, 'jp', name).art, undefined);
  assert.equal(serverBannerPresentation(japanese, global, 'jp', 'Standard Pool #42').name, undefined);
});

test('an event can provide its selected server title, official original art and web article', () => {
  const url = 'https://ark-jp-static-online.yo-star.com/announce/images/ccb.png';
  const source = 'https://www.arknights.jp/news/5298';
  const jp = window({ localName: '危機契約#5 作戦コード「澄墨」', timingSource: source, art: { url, sha1: 'abc' } });
  assert.deepEqual(serverEventPresentation(jp, 'jp'), { name: jp.localName, art: url, lang: 'ja' });
  assert.equal(serverEventArticle(jp, 'jp'), source);
  assert.equal(serverEventArticle(jp, 'en'), undefined);
  assert.equal(serverEventArticle({ ...jp, timingSource: 'https://raw.githubusercontent.com/game/tables.json' }, 'jp'), undefined);
  const kr = window({ timingSource: 'https://cafe.naver.com/f-e/cafes/29703924/articles/1251079' });
  assert.equal(serverEventArticle(kr, 'kr'), kr.timingSource);
  assert.equal(serverEventArticle(kr, 'jp'), undefined);
});

test('Global news links identify the official website or a direct ArknightsEN post', () => {
  const post = 'https://x.com/ArknightsEN/status/2134936932098707795';
  assert.equal(globalNewsSite('https://www.arknights.global/news/4814'), 'arknights.global');
  assert.equal(globalNewsSite(post), 'X');
  assert.equal(serverEventArticle(window({ timingSource: post }), 'en'), post);
  assert.equal(serverEventArticle(window({ timingSource: post }), 'jp'), undefined);
  for (const source of [post.replace('ArknightsEN', 'Other'), post.replace('x.com', 'x.com.example'), post + '/photo/1']) {
    assert.equal(globalNewsSite(source), undefined);
    assert.equal(serverEventArticle(window({ timingSource: source }), 'en'), undefined);
  }
});

const table: RegionalSchedules = { version: 1, servers: {
  en: { sources: {},
    events: { '[Rerun] A Flurry to the Flame Rerun': window({ activityId: 'act24sre', localName: 'A Flurry to the Flame' }), 'Global Only': window({ activityId: 'act1global' }),
      'Another Event': window({ activityId: 'act9side' }), '[Reclamation Algorithm] Relaunch Anchor': window({ modeId: 'sandbox_1' }) },
    banners: { 'Sharpened by Flame Rerun': window({ poolId: 'LINKAGE_EN_42_0_7' }), 'Standard Pool #181 (Global)': window({ poolId: 'DOUBLE_EN_42_0_9' }),
      'Joint Operation #21': window({ poolId: 'NORM_EN_40_0_3' }), 'Rage of The Many': window({ poolId: 'SINGLE_EN_41_0_2' }), 'Other Pool': window({ poolId: 'LIMITED_EN_30_0_1' }) } },
  jp: { sources: {},
    events: { '[Rerun] A Flurry to the Flame Rerun': window({ activityId: 'act24sre', localName: '紅炎遣らう落葉・復刻 ', art: { url: 'https://ark-jp-static-online.yo-star.com/announce/images/a.png', sha1: 'a' } }),
      'Another Event': window({ activityId: 'act8side', localName: '別のイベント' }), 'JP Only': window({ activityId: 'act1jp', localName: '日本だけ' }),
      '[Reclamation Algorithm] Relaunch Anchor': window({ modeId: 'sandbox_1', localName: '新たな礎' }) },
    banners: { 'Sharpened by Flame Rerun': window({ poolId: 'LINKAGE_JP_42_0_7', localName: '炎に研がれし鋭刃', art: { url: 'https://ark-jp-static-online.yo-star.com/announce/images/b.png', sha1: 'b' } }),
      'Standard Pool #181 (Global)': window({ poolId: 'DOUBLE_JP_42_0_9', localName: 'スカウト最初の10回以内に★5以上確定！', art: { url: 'https://ark-jp-static-online.yo-star.com/announce/images/c.png', sha1: 'c' } }),
      'Joint Operation #21': window({ poolId: 'NORM_JP_40_0_3', localName: '連合作戦' }), 'Rage of The Many': window({ poolId: 'SINGLE_JP_41_0_2', localName: '道を拓く者' }),
      'Other Pool': window({ poolId: 'LIMITED_JP_30_0_2', localName: '別のスカウト' }) } },
  kr: { sources: {},
    events: { '[Rerun] A Flurry to the Flame Rerun': window({ activityId: 'act24sre', localName: '불을 쫓는 낙엽 (재개방)' }) },
    banners: { 'Sharpened by Flame Rerun': window({ poolId: 'LINKAGE_KR_42_0_7', localName: '불꽃으로 벼려진' }) } },
} };

test('a language reads the names and art of the server that publishes it, and no other', () => {
  assert.deepEqual(['ja', 'ko', 'en', 'zh-CN', 'zh-TW', 'fr', 'toString'].map(materialServer), ['jp', 'kr', null, null, null, null, null]);
  assert.deepEqual(officialEvent(table, 'ja', '[Rerun] A Flurry to the Flame Rerun'),
    { name: '紅炎遣らう落葉・復刻', art: 'https://ark-jp-static-online.yo-star.com/announce/images/a.png' }, 'the name is trimmed');
  assert.deepEqual(officialEvent(table, 'ko', '[Rerun] A Flurry to the Flame Rerun'), { name: '불을 쫓는 낙엽 (재개방)' });
  assert.deepEqual(officialBanner(table, 'ja', 'Sharpened by Flame Rerun'), { name: '炎に研がれし鋭刃', art: 'https://ark-jp-static-online.yo-star.com/announce/images/b.png' });
  assert.deepEqual(officialBanner(table, 'ja', 'Rage of The Many'), { name: '道を拓く者' });
  // A mode's season is the same record by its mode id.
  assert.deepEqual(officialEvent(table, 'ja', '[Reclamation Algorithm] Relaunch Anchor'), { name: '新たな礎' });
  for (const lang of ['en', 'fr', 'zh-CN', 'zh-TW']) {
    assert.equal(officialEvent(table, lang, '[Rerun] A Flurry to the Flame Rerun'), null, lang);
    assert.equal(officialBanner(table, lang, 'Sharpened by Flame Rerun'), null, lang);
  }
  assert.equal(officialEvent(undefined, 'ja', 'Anything'), null);
  assert.equal(officialEvent(table, 'ja', 'Global Only'), null);
});

test('a rotating pool keeps Global\'s name and art, and so does a record the two servers do not share', () => {
  // Standard, Kernel and Joint Operation pools: each server draws up its own, and the table's
  // "name" for them is a tagline.
  assert.equal(officialBanner(table, 'ja', 'Standard Pool #181 (Global)'), null);
  assert.equal(officialBanner(table, 'ja', 'Joint Operation #21'), null);
  // The same site name over two different game records is not the same event or banner.
  assert.equal(officialEvent(table, 'ja', 'Another Event'), null);
  assert.equal(officialEvent(table, 'ja', 'JP Only'), null);
  assert.equal(officialBanner(table, 'ja', 'Other Pool'), null);
});

test('an event or banner announced before its client lists it takes its own server\'s name and art', () => {
  const art = { url: 'https://ark-jp-static-online.yo-star.com/announce/images/n.png', sha1: 'n', path: 'regional-board-art/jp/n.webp' };
  const jp = (rest: Partial<RegionalWindow>) => window({ startAt: '2026-12-17T07:00:00.000Z', status: 'announced', localName: '確定せし混沌', art, ...rest });
  const en = window({ startAt: '2026-12-17T15:00:00.000Z', status: 'announced' });
  const at = (own: RegionalWindow, global: RegionalWindow = en, name = 'Deterministic Chaos'): RegionalSchedules => ({ version: 1, servers: {
    en: { sources: {}, events: { [name]: { ...global, activityId: 'act21mini' } }, banners: { [name]: global } }, jp: { sources: {}, events: { [name]: own }, banners: { [name]: own } } } } as RegionalSchedules);
  const shown = { name: '確定せし混沌', art: art.url };
  assert.deepEqual(officialBanner(at(jp({})), 'ja', 'Deterministic Chaos'), shown);
  assert.deepEqual(officialEvent(at(jp({})), 'ja', 'Deterministic Chaos'), shown);
  assert.deepEqual(serverBannerPresentation(jp({}), en, 'jp', 'Deterministic Chaos'), { name: '確定せし混沌', art: `/${art.path}`, lang: 'ja' });
  // Another run of the name, a date only datamined, and an id that differs are not this record.
  for (const other of [jp({ startAt: '2026-12-19T07:00:00.000Z' }), jp({ status: 'datamined' }), jp({ poolId: 'LIMITED_JP_1_0_1' })]) {
    assert.equal(officialBanner(at(other), 'ja', 'Deterministic Chaos'), null);
    assert.equal(serverBannerPresentation(other, en, 'jp', 'Deterministic Chaos').art, undefined);
  }
  for (const name of ['Standard Pool #182 (Global)', 'Kernel #68 (Global)']) {
    assert.equal(officialBanner(at(jp({}), en, name), 'ja', name), null, name);
    assert.equal(serverBannerPresentation(jp({}), en, 'jp', name).art, undefined, name);
  }
  assert.equal(officialBanner(at(jp({}), en, '[jo] Joint Operation 23'), 'ja', '[jo] Joint Operation 23'), null);
  assert.equal(serverBannerPresentation(jp({ localName: '連合作戦' }), en, 'jp', '[jo] Joint Operation 23').name, '連合作戦 #23');
});

test('over the real table no tagline is ever said as a banner\'s name', () => {
  const real = JSON.parse(fs.readFileSync('data/regional-schedules.json', 'utf8')) as RegionalSchedules;
  for (const [lang, server] of [['ja', 'jp'], ['ko', 'kr']] as const) {
    const banners = real.servers[server]?.banners ?? {};
    const said = new Map<string, string[]>();
    for (const [name, row] of Object.entries(banners)) {
      const official = officialBanner(real, lang, name);
      if (/^(?:NORM|DOUBLE|CLASSIC|CLASSIC_DOUBLE|FESCLASSIC|SPECIAL|ATTAIN|CLASSIC_ATTAIN)_/.test(row.poolId ?? '')) assert.equal(official, null, `${lang} ${name}`);
      if (official?.name) said.set(official.name, [...(said.get(official.name) ?? []), name]);
    }
    assert.ok(said.size > 20, `${lang}: ${said.size} banners have an official name`);
    // A real name belongs to one banner and its reruns; a tagline would sit on hundreds.
    for (const [name, rows] of said) assert.ok(rows.length <= 3, `${lang}: "${name}" is said for ${rows.length} banners: ${rows.slice(0, 4).join(', ')}`);
    const events = Object.keys(real.servers[server]?.events ?? {}).map(name => officialEvent(real, lang, name)?.name).filter(Boolean);
    assert.ok(events.length > 50, `${lang}: ${events.length} events have an official name`);
    assert.equal(new Set(events).size, events.length, `${lang}: every event's official name is its own`);
    for (const name of [...said.keys(), ...events]) assert.equal(name, name!.trim());
  }
});

test('by Global\'s own records no Standard, Kernel or Joint Operation banner takes another server\'s name or art', () => {
  // The rule above reads the pool's kind off its game id. This reads the site's banner records
  // instead (their category and name), so a pool kind the rule does not know cannot slip by.
  const real = JSON.parse(fs.readFileSync('data/regional-schedules.json', 'utf8')) as RegionalSchedules;
  const records = JSON.parse(fs.readFileSync('data/headhunting_banners.json', 'utf8')) as { name: string; category: string }[];
  const rotating = records.filter(banner => banner.category === 'standard_pool' || banner.category === 'kernel' || /^Joint Operation\b/.test(banner.name));
  assert.ok(rotating.length > 200, `${rotating.length} rotating banners on record`);
  const withRows = rotating.filter(banner => real.servers.jp?.banners?.[banner.name] || real.servers.kr?.banners?.[banner.name]);
  assert.ok(withRows.length > 100, `${withRows.length} of them have a JP or KR row to refuse`);
  for (const banner of rotating) for (const lang of ['ja', 'ko']) assert.equal(officialBanner(real, lang, banner.name), null, `${lang} ${banner.name}`);
});

test('Global uses announced event art and title without renaming numbered pools or historical reruns', () => {
  const event = window({ localName: 'My Little Pony – Friendship Sign-In', status: 'announced',
    art: { url: 'https://webusstatic.yo-star.com/notice.jpg', sha1: 'abc' } });
  assert.deepEqual(serverEventPresentation(event, 'en'), { name: event.localName, art: event.art!.url, lang: 'en' });
  assert.equal(serverEventPresentation({ ...event, art: undefined }, 'en').name, undefined);
  assert.equal(serverEventPresentation({ ...event, status: 'datamined' }, 'en').name, undefined);
  assert.equal(serverEventPresentation({ ...event, poolId: 'NORM_EN_42_0_8' }, 'en').name, undefined);
});

test('regional news keeps publisher links first and accepts only the matching server without a timing window', () => {
  const jp = 'https://x.com/ArknightsStaff/status/2135720736790814899';
  const kr = 'https://x.com/ArknightsKorea/status/2135714752685093269';
  const cafe = 'https://cafe.naver.com/arknightskor/1251551';
  const article = 'https://www.arknights.jp/news/5365';
  assert.equal(serverEventArticle(undefined, 'jp', jp), jp);
  assert.equal(serverEventArticle(undefined, 'kr', kr), kr);
  assert.equal(serverEventArticle(undefined, 'kr', cafe), cafe);
  assert.equal(serverEventArticle(window({ timingSource: cafe }), 'kr', kr), cafe);
  assert.equal(serverEventArticle(window({ timingSource: article }), 'jp', jp), article);
  assert.equal(serverEventArticle(undefined, 'jp', kr), undefined);
  for (const source of [jp, kr + '/photo/1', kr.replace('Korea', 'Korea2'), 'https://cafe.naver.com/f-e/cafes/1/articles/1251551']) {
    assert.equal(serverEventArticle(undefined, 'kr', source), undefined);
  }
});

test('a regional-only article never opens an empty News section on another server', () => {
  const articles = { jp: 'https://www.arknights.jp/news/5365' };
  assert.equal(hasEventNews('en', articles, [], []), false);
  assert.equal(hasEventNews('jp', articles, [], []), true);
  assert.equal(hasEventNews('kr', articles, [], []), false);
  assert.equal(hasEventNews('en', {}, [], [{ server: 'kr' }]), false);
  assert.equal(hasEventNews('kr', {}, [], [{ server: 'kr' }]), true);
  assert.equal(hasEventNews('kr', articles, [{}], []), true);
  assert.equal(hasEventNews('jp', {}, [], [{}]), true);
});
