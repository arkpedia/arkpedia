import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { editionHref, musicPage, pageEdition, sharedPage, SHARED_PAGES } from '@/lib/edition/routes';
import { aboutItems, footerLinks } from '@/endfield/lib/about';
import { ownPath, siteHref } from '@/endfield/lib/siteHref';
import { autoplayGames } from '@/lib/music/songFilter';
import { endfieldBoard, gameFromKinds } from '@/lib/tier-list/catalogue';
import { newChart } from '@/lib/tier-list/chartStore';
import { newTierList } from '@/lib/tier-list/store';

// The route says the edition; a name that only begins like it does not.
assert.equal(pageEdition('/endfield/music'), 'endfield');
assert.equal(pageEdition('/endfield'), 'endfield');
assert.equal(pageEdition('/endfields'), 'arknights');
assert.equal(pageEdition('/music'), 'arknights');

for (const [page, endfield] of Object.entries(SHARED_PAGES)) {
  assert.equal(sharedPage(page), page);
  assert.equal(sharedPage(endfield), page);
  assert.equal(editionHref('endfield', page), endfield);
  assert.equal(editionHref('arknights', endfield), page);
  assert.equal(editionHref('endfield', endfield), endfield);
}
assert.equal(editionHref('endfield', '/music?view=queue#music-lyrics'), '/endfield/music?view=queue#music-lyrics');
assert.equal(editionHref('endfield', '/account?settings=1#profile'), '/endfield/account?settings=1#profile');
assert.equal(editionHref('endfield', '/privacy#translation-reports'), '/endfield/privacy#translation-reports');
for (const path of ['/about', '/privacy', '/cookies', '/support', '/credits', '/whats-new']) {
  const href = siteHref(path);
  assert.equal(sharedPage(href), path);
  assert.ok(aboutItems.some(item => item.href === path));
  if (!['/support', '/whats-new'].includes(path)) assert.ok(footerLinks.some(item => item.href === href));
}
assert.equal(editionHref('endfield', '/operators'), '/operators');
assert.equal(musicPage('/endfield/music/discover'), '/music/discover');
assert.equal(musicPage('/endfield/tier-list'), null);

// A new board in an Endfield maker is an Endfield board.
assert.equal(gameFromKinds(newTierList('endfield').kinds), 'endfield');
assert.equal(gameFromKinds(newChart('endfield').kinds), 'endfield');
assert.equal(gameFromKinds(newTierList('arknights').kinds), 'arknights');

// The Endfield makers open with a board from Arkpedia's when everything on it is Endfield's.
const filters = { kinds: ['icons' as const], rarities: [6, 5] };
assert.equal(endfieldBoard(filters, []), null);
assert.equal(endfieldBoard({ ...filters, kinds: ['efOperators'] }, ['op:Amiya']), null);
assert.equal(gameFromKinds(endfieldBoard(filters, ['ef:op:x'])!.kinds), 'endfield');

// Autoplay under "Arknights" goes on with Arknights after an Arknights song, on any page.
assert.equal(autoplayGames('endfield', 'arknights', { id: 'a', game: 'arknights' } as never), 'arknights');
assert.equal(autoplayGames('endfield', 'arknights', undefined), 'endfield');
assert.equal(autoplayGames('endfield', 'all', { id: 'a', game: 'arknights' } as never), 'endfield');
assert.equal(autoplayGames('arknights', 'all', undefined), 'all');

// A music address written straight into a link or a push leaves Arkpedia Endfield for the
// Arknights pages. Every one in the shared music code goes through the edition (useEditionHref,
// editionHref), and every comparison with one through musicPage.
const files = ['components/music', 'lib/music'].flatMap(dir => readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter(name => /\.tsx?$/.test(name)).map(name => `${dir}/${name}`));
assert.ok(files.length > 40);
const bare = [/href=(?:"|\{["'`])\/music/, /href=\{(?:MUSIC_VIEW_HREF|albumHref|queueSource)\b/, /router\.(?:push|replace)\(["'`]\/music/, /(?:pathname|asPath)\s*[!=]==?\s*['"]\/music/, /pathname:\s*['"]\/music/];
const found = files.flatMap(file => readFileSync(file, 'utf8').split('\n')
  .flatMap((line, index) => (bare.some(pattern => pattern.test(line)) ? [`${file}:${index + 1} ${line.trim().slice(0, 120)}`] : [])));
assert.deepEqual(found, []);

// The edition's components write its own addresses ("/operators/ardelia"), which in this app belong
// to the Arknights pages: each one a reader can follow goes through siteHref.
assert.equal(siteHref('/'), '/endfield');
assert.equal(siteHref('/operators/ardelia?skill=battle'), '/endfield/operators/ardelia?skill=battle');
assert.equal(siteHref('/music/discover?facet=album%3A1'), '/endfield/music/discover?facet=album%3A1');
assert.equal(siteHref('/polls/tier-list'), '/endfield/tier-list');
assert.equal(siteHref('/world'), '/endfield/community');
assert.equal(ownPath('/endfield'), '/');
assert.equal(ownPath('/endfield/operators/[slug]'), '/operators/[slug]');
assert.equal(ownPath('/endfields'), '/endfields');
const edition = ['endfield/views', 'endfield/components'].flatMap(dir => readdirSync(dir, { encoding: 'utf8' })
  .filter(name => /\.tsx?$/.test(name)).map(name => `${dir}/${name}`));
assert.ok(edition.length > 25);
const unplaced = [/\bhref=(?:"|\{["'`])\/(?!endfield\/)/, /\bhref=\{(?:href|story|\w+\.href|operatorPath|weaponOperatorsPath|storyPath)\b/,
  /router\.(?:push|replace)\((?!siteHref|\{ pathname: siteHref|path\b)/i, /pathname:\s*['"`]\//];
// The two links that are not the edition's: a credit's own site, and a grid tile whose address was placed above it.
const placed = new Set(['endfield/components/Navigation.tsx', 'endfield/components/OperatorGrid.tsx', 'endfield/components/MusicHandoverPage.tsx']);
assert.deepEqual(edition.flatMap(file => placed.has(file) ? [] : readFileSync(file, 'utf8').split('\n')
  .flatMap((line, index) => unplaced.some(pattern => pattern.test(line)) ? [`${file}:${index + 1} ${line.trim().slice(0, 120)}`] : [])), []);
console.log('edition routes: ok');
