import assert from 'node:assert/strict';
import test from 'node:test';
import { CHIBI_FURNITURE } from '../../lib/operators/chibiRoutine';
import pin from '../../config/interface-art.json';
import { assetUrl } from '../../lib/assets/assetUrl';
import { contentUrl } from '../../lib/content/urls';
import { endfieldBanners, ENDFIELD_SOURCE } from '../../lib/polls/endfield';
import { externalGameScheduleEvents } from '../../lib/schedule/externalGameCollabs';

const images = /^https:\/\/assets\.arkpedia\.net\/arkpedia\/arkpedia-image-assets\/[a-f0-9]{40}\//;

test('Endfield poll and shared images use the same media IDs and R2 originals', () => {
  assert.equal(endfieldBanners.length, 9);
  assert.equal(new Set(endfieldBanners.map(row => row.id)).size, 9);
  for (const { id, artwork, image } of endfieldBanners) {
    assert.match(image!, images);
    assert.match(artwork!.original, images);
    assert.equal(image, assetUrl(pin.repository, pin.revision, 'endfield/polls/thumb/' + id + '.webp'));
    assert.equal(artwork!.original, assetUrl(pin.repository, pin.revision, 'endfield/polls/' + id + '.jpg'));
  }
  assert.match(ENDFIELD_SOURCE, /^https:\/\/x\.com\/AKEndfield\/status\//);
});

test('collaboration posters resolve to the release, preserving the external announcement link', () => {
  const pictured = externalGameScheduleEvents().filter(row => row.poster);
  assert.ok(pictured.length >= 4);
  for (const { poster, externalGame } of pictured) {
    assert.equal(poster, '/content-art/collaborations/' + externalGame!.id + '.webp');
    assert.match(contentUrl(poster!), images);
    assert.match(externalGame!.source, /^https:\/\//);
  }
});

test('chibi breaks use the chair and bed from the reviewed interface artwork', () => {
  assert.equal(CHIBI_FURNITURE.sit.image, assetUrl(pin.repository, pin.revision, 'content-art/furniture/furni_s2_chair_l_01.png'));
  assert.equal(CHIBI_FURNITURE.sleep.image, assetUrl(pin.repository, pin.revision, 'content-art/furniture/furni_s1_bed_01.png'));
});
