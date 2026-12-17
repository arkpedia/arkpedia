import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { editionHref, musicPage, pageEdition, sharedPage, SHARED_PAGES } from '@/lib/edition/routes';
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
console.log('edition routes: ok');
