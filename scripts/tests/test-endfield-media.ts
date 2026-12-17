import './css-modules';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import OperatorMedia from '../../endfield/components/OperatorMedia';
import { contentUrl } from '../../lib/content/urls';
import { operators } from '../../data/endfield-tier-list.json';
import { artworkList, potentialUrl, splashUrl, stepArtwork, studioUrl } from '../../endfield/lib/media';
import { readRecord } from '../../endfield/lib/files';
import type { Reference } from '../../endfield/lib/reference';

test('Endfield starts on the published splash and links each operator directly to Studio without loading an external viewer', () => {
  for (const { id, name, image } of operators) {
    const html = renderToStaticMarkup(createElement(OperatorMedia, { id, name, portrait: image }));
    assert.equal(splashUrl(id), `/endfield/splash/${id}.webp`);
    assert.equal(studioUrl(id), `https://studio.warfarin.wiki/char?id=${id}`);
    assert.ok(html.includes(`src="${contentUrl(splashUrl(id))}"`), name);
    assert.ok(html.includes(`href="${studioUrl(id)}"`), name);
    assert.doesNotMatch(html, /<iframe|<script|<link|src="(?!https:\/\/assets\.arkpedia\.net\/)https?:/i, name);
    assert.ok(html.includes(`aria-label="3D model in Warfarin Studio — ${name} (opens in a new tab)"`), name);
    assert.match(html, /target="_blank" rel="noopener noreferrer"/, name);
  }
});

test('Warfarin Studio URLs encode the operator ID as a single parameter', () => {
  const id = 'chr_0011&extra=1';
  const url = new URL(studioUrl(id));
  assert.equal(url.origin, 'https://studio.warfarin.wiki');
  assert.equal(url.pathname, '/char');
  assert.deepEqual([...url.searchParams], [['id', id]]);
});

test('Artwork starts with splash, falls back to the portrait, and cycles in item order', () => {
  const first = { id: 'item_pic_1_chr_0004_pelica', title: 'The Guide', level: 1, artist: 'STAR影法师' };
  const second = { id: 'item_pic_1_ex01_chr_0004_pelica', title: 'The Revelation', level: 1 };
  const options = artworkList('Perlica', 'splash', 'portrait', [first, second]);
  assert.deepEqual(options.map(option => option.label), ['Splash art', 'Potential 1 · The Guide', 'Potential 1 · The Revelation']);
  assert.equal(options[1].artist, first.artist);
  assert.equal(options[2].url, '/endfield/potential/item_pic_1_ex01_chr_0004_pelica.webp');
  assert.equal(artworkList('Perlica', 'portrait', 'portrait', [])[0].alt, 'Perlica portrait');
  assert.equal(stepArtwork(0, -1, options.length), 2);
  assert.equal(stepArtwork(2, 1, options.length), 0);
});

const profiles = readRecord<Reference>('endfield-reference.json')?.operators;
test('An operator page only renders the chosen illustration at full size', {
  skip: !profiles?.chr_0004_pelica.potentialArt && 'Earlier content snapshot',
}, () => {
  const ids = new Set<string>();
  for (const { id, name, image } of operators) {
    const potential = (profiles?.[id].potentialArt ?? []).map(art => ({ ...art, thumbnail: potentialUrl(art.id, true) }));
    assert.ok(potential.length, name);
    const html = renderToStaticMarkup(createElement(OperatorMedia, { id, name, portrait: image, potential }));
    for (const art of potential) {
      assert.ok(!ids.has(art.id) && art.id.endsWith('_' + id));
      ids.add(art.id);
      assert.ok(html.includes(`src="${contentUrl(art.thumbnail)}"`));
      assert.ok(!html.includes(`src="${contentUrl(potentialUrl(art.id))}"`));
    }
  }
});
