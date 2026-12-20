import assert from 'node:assert/strict';
import test from 'node:test';
import { unpackPageProps } from '@/lib/content/pageRows';
import { encodePollProps, restorePollProps } from '@/lib/polls/overviewPageData';
import { activePollBanners, bannerChoice, parseBallot, stampKey, type PollBanner } from '@/lib/polls/pull-poll';
import { skinRatingRows } from '@/lib/polls/skin-rating-statistics';

const banners: PollBanner[] = Array.from({ length: 12 }, (_, i) => ({
  id: String(i), name: 'Banner', operators: ['A'], aliases: [], start: '2026-01-01',
  end: '2026-12-20', endAt: i ? null : '2026-12-20T11:00:00Z', estimated: !i, image: null,
}));
const skins = Array.from({ length: 20 }, (_, i) => ({
  id: String(i), operator: '雪', name: 'Ice', aliases: ['氷'],
  image: i === 0 ? null : i === 1 ? 'https://example.org/ice.webp'
    : i === 2 ? '/six-star-skins/雪 - Ice.webp?v=pinned' : '/six-star-skins/雪 - Ice.webp',
}));
const props = {
  skins, pullBanners: banners, pullPortraits: { A: { icon: '/portrait.webp', rarity: 5 } },
  now: Date.parse(banners[0].endAt!), previousArt: ['/prev.webp'], showcase: [],
  previousLeaders: [{ id: 'A', name: 'A', image: '/prev.webp', rank: 1 }], makerSamples: [],
  __contentTables: { example: [] }, __contentRelease: { release: 'release', media: {} },
};

test('Polls keeps the full ballot history, leaders and custom artwork without shipping vote portraits', () => {
  const source = JSON.stringify(props);
  const wire = JSON.parse(JSON.stringify(encodePollProps(props)));
  assert.deepEqual(wire.__rowFields, ['skins', 'pullBanners']);
  assert.ok(!('pullPortraits' in wire));
  const rows = unpackPageProps<Parameters<typeof restorePollProps>[0]>(wire);
  assert.equal(rows.skins?.[3].image, 6);
  const serialized = JSON.stringify(rows);
  const page = restorePollProps(rows);
  const { pullPortraits, ...overview } = props;
  assert.equal(JSON.stringify(page), JSON.stringify(overview));
  assert.equal(JSON.stringify(props), source);
  assert.equal(JSON.stringify(rows), serialized);
  assert.equal(restorePollProps(props), props);
  assert.equal(restorePollProps(page), page);

  const scores = skins.map((skin, i) => ({ skin: skin.id, total: i % 10 + 1, ratings: 1 }));
  assert.deepEqual(skinRatingRows(scores, page.skins!, 'skins'), skinRatingRows(scores, skins, 'skins'));
  const ballot = parseBallot({ 0: { A: 1 }, 1: { A: 0 } }, page.pullBanners!);
  for (const now of [props.now - 1, props.now, props.now + 1]) {
    const progress = (list: PollBanner[]) => activePollBanners(list, now).map(b => [b.id, bannerChoice(ballot[b.id], b)]);
    assert.deepEqual(progress(page.pullBanners!), progress(banners));
  }
  const forbidden = new Proxy(pullPortraits, { get() { throw Error('Banner preview read a portrait'); } });
  assert.equal(stampKey(undefined, banners[0], forbidden), '');
});

test('Polls leaves older missing and incompatible skin lists alone', () => {
  const legacy = { now: 1, previousArt: [], showcase: [] };
  assert.equal(encodePollProps(legacy), legacy);
  for (const skin of [null, 'legacy', { ...skins[0], image: 3 }]) {
    const unknown = JSON.parse(JSON.stringify({ ...props, skins: [...skins, skin] }));
    assert.equal(encodePollProps(unknown), unknown);
    assert.equal(restorePollProps(unknown), unknown);
  }
});
