import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import imported from '../../config/discovered-home-cosmetics.json';
import curated from '../../config/event-cosmetic-previews.json';
import { getHomePreview, homePreviewCatalogue, type HomePreview } from '../../lib/home/previews';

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
