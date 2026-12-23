import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { ProjectedLayout } from '../../components/events/ProjectedHomeLayout';
import imported from '../../config/discovered-home-cosmetics.json';
import curated from '../../config/event-cosmetic-previews.json';
import { getHomePreview, HOME_THUMBNAILS, homePreviewCatalogue, type HomePreview } from '../../lib/home/previews';

test('each background and UI theme has a bundled picker thumbnail', () => {
  const { backgrounds, themes } = homePreviewCatalogue();
  for (const { id } of [...backgrounds, ...themes]) {
    const file = `public${HOME_THUMBNAILS}/${id}.webp`;
    assert.ok(existsSync(file), `Missing ${file}. Run npm run generate:home-thumbnails`);
    assert.equal(readFileSync(file).toString('ascii', 8, 12), 'WEBP', file);
  }
});

test('every imported and curated background works alone and with every UI theme', () => {
  const { backgrounds, themes } = homePreviewCatalogue();
  const rooms = new Set(Object.keys(imported.backgrounds));
  const skins = new Set(Object.keys(imported.themes));
  for (const { scene, theme } of curated as HomePreview[]) {
    if (scene.gameData) rooms.add(scene.gameData.id);
    if (theme?.gameData) skins.add(theme.gameData.id);
  }
  assert.deepEqual(new Set(backgrounds.map(item => item.id)), rooms);
  assert.deepEqual(new Set(themes.map(item => item.id)), skins);
  for (const id of rooms) {
    const room = getHomePreview(id);
    assert.equal(room?.scene.gameData?.id, id);
    assert.equal(room?.theme, undefined);
    assert.ok(room && existsSync('public' + room.scene.image), id);
    if (room.scene.native) assert.ok(existsSync('public' + room.scene.native), id);
    for (const theme of skins) {
      const pair = getHomePreview(id, theme);
      assert.deepEqual(pair?.scene, room.scene);
      assert.deepEqual(pair?.music, room.music);
      assert.equal(pair?.theme?.gameData?.id, theme);
      assert.ok(pair?.theme?.layout && existsSync('public' + pair.theme.layout.manifest), theme);
    }
  }
});

test('all HUD counters and progress labels have visible sizes, with the original Sanity sprites', () => {
  for (const { id } of homePreviewCatalogue().themes) {
    const root = `public/event-preview/${id}`;
    const { layers }: ProjectedLayout = JSON.parse(readFileSync(root + '/layout.json', 'utf8'));
    for (const slot of ['level', 'doctor', 'lmd', 'orundum', 'originite', 'sanity', 'maxSanity', 'progress']) {
      const matches = layers.filter(layer => layer.text === slot);
      assert.equal(matches.length, 1, id + ' ' + slot);
      const [layer] = matches;
      assert.ok(layer.width > 0 && layer.height > 0 && Number(layer.fontSize) > 0, id + ' ' + slot);
      if (layer.bitmap) {
        assert.ok(existsSync(root + '/' + layer.bitmap.atlas + '.webp'));
        assert.equal(Object.keys(layer.bitmap.glyphs).join(''), '0123456789');
      }
    }
    if (id === 'tm_rogue_3') {
      for (const sprite of ['btn_battle_ap', 'btn_battle_prg']) {
        assert.ok(layers.some(layer => layer.sprite === sprite) && existsSync(root + '/' + sprite + '.webp'));
      }
      assert.equal(layers.find(layer => layer.text === 'sanityTitle')?.alignment, 5);
      assert.equal(layers.find(layer => layer.text === 'maxSanity')?.alignment, 3);
    }
    if (id === 'tm_avemujica_1' || id === 'tm_sanrio_1' || id === 'tm_lonetrail_1') {
      const slot = id === 'tm_lonetrail_1' ? 'maxSanity' : 'sanity';
      assert.ok(layers.find(layer => layer.text === slot)?.bitmap, id);
    }
  }
});
