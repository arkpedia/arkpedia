import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { nextAssetUrl } from '../../lib/assets/assetRetry';
import { contentUrl } from '../../lib/content/urls';
import { catalogueItems, efOperatorItemId, mergeTierCatalogue, type TierCatalogue } from '../../lib/tier-list/catalogue';
import {
  cachedEndfieldPreviews, ENDFIELD_PREVIEWS, isEndfieldDetails, loadEndfieldPreviews, type EndfieldPreviews,
} from '../../lib/tier-list/endfieldPreview';

test('the generated preview table includes only visible Endfield operators with combat data', () => {
  const catalogue = JSON.parse(fs.readFileSync('data/tier-list-catalogue.json', 'utf8')) as TierCatalogue;
  const previews = JSON.parse(fs.readFileSync('public' + ENDFIELD_PREVIEWS, 'utf8')) as EndfieldPreviews;
  const { operators } = JSON.parse(fs.readFileSync('data/endfield-tier-list.json', 'utf8')) as {
    operators: { id: string; details?: unknown }[];
  };
  const visible = catalogueItems(catalogue).filter(item => item.kind === 'efOperators');
  assert.ok(visible.length);
  assert.ok(visible.every(item => item.efPreviews && !('details' in item)));
  assert.ok(catalogue.efOperators?.every(tuple => tuple.length <= 4));
  const expected = operators.filter(op => op.details && visible.some(item => item.id === efOperatorItemId(op.id)));
  assert.deepEqual(previews, Object.fromEntries(expected.map(op => [efOperatorItemId(op.id), op.details])));
  for (const details of Object.values(previews)) {
    assert.ok(isEndfieldDetails(details));
    assert.ok(!isEndfieldDetails({ ...details, skills: Array(4).fill(details.skills[0]) }));
    assert.ok(!isEndfieldDetails({ ...details, stats: { ...details.stats, level: 0 } }));
  }
});

test('a pre-preview catalogue uses the deployment copy even if bundled tiles fill a missing pool', () => {
  const bundled: TierCatalogue = { operators: [], efOperators: [['chr_0002_endminm', 'Endministrator (Male)', 6]], efPreviews: true };
  const release = { release: 'live', baseUrl: 'https://example.test/live', assets: {} };
  for (const [catalogue, expected] of [
    [bundled, release.baseUrl + '/public' + ENDFIELD_PREVIEWS],
    [mergeTierCatalogue({ operators: [] }, bundled), ENDFIELD_PREVIEWS],
    [mergeTierCatalogue({ operators: [], efOperators: bundled.efOperators }, bundled), ENDFIELD_PREVIEWS],
  ] as const) {
    const [item] = catalogueItems(catalogue);
    assert.equal(item.efPreviews ? contentUrl(ENDFIELD_PREVIEWS, release) : ENDFIELD_PREVIEWS, expected);
  }
});

test('a transient raw 404 retries automatically, then stays warm at the original release URL', async t => {
  const url = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data/abc123/release/public' + ENDFIELD_PREVIEWS;
  const requested: string[] = [];
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    requested.push(path);
    return requested.length === 1 ? new Response(null, { status: 404 }) : Response.json({});
  });
  const result = await loadEndfieldPreviews(url);
  assert.equal(await loadEndfieldPreviews(url), result);
  assert.deepEqual(requested, [url, nextAssetUrl(url)]);
});

test('fast cycling shares one request and a late response cannot overwrite a newer release', async t => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finish = resolve; });
  const fetcher = t.mock.method(globalThis, 'fetch', (url: string) => url === '/old' ? pending : Promise.resolve(Response.json({})));
  const first = loadEndfieldPreviews('/old');
  assert.equal(first, loadEndfieldPreviews('/old'));
  const next = await loadEndfieldPreviews('/new');
  finish(Response.json({}));
  await first;
  assert.equal(cachedEndfieldPreviews('/new'), next);
  assert.equal(cachedEndfieldPreviews('/old'), undefined);
  assert.equal(fetcher.mock.callCount(), 2);
});
