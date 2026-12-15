import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { CLOUD_KEYS } from '../../lib/cloud-account/data';
import { BACKUP_STORES } from '../../lib/account/backup';
import { musicKey } from '../../lib/music/edition';
import { musicFavoritesKey } from '../../lib/music/musicFavorites';
import { musicPlaylistsKey } from '../../lib/music/musicPlaylists';
import { musicResumeKey } from '../../lib/music/musicResume';

// Readers' saved music lives under these exact strings; renaming one loses it in every browser.
test('each music library keeps its settings under the keys it always had', () => {
  assert.deepEqual(
    [musicFavoritesKey('arknights'), musicPlaylistsKey('arknights'), musicResumeKey('arknights'), musicKey('musicVolume', 'arknights')],
    ['musicFavorites', 'arkpedia.music-playlists.v1', 'arkpediaMusicResume', 'musicVolume']);
  assert.deepEqual(
    [musicFavoritesKey('endfield'), musicPlaylistsKey('endfield'), musicResumeKey('endfield'), musicKey('musicVolume', 'endfield')],
    ['endfield:musicFavorites', 'endfield:arkpedia.music-playlists.v1', 'endfield:arkpediaMusicResume', 'endfield:musicVolume']);
});

// The backup, import, export and cloud save carry the Arknights library by name, so the list is
// the same whichever edition the build is. Before, an Endfield build swapped in its own keys,
// and a save from one edition was an "unsupported field" to the other.
test('the cloud save and backup keep the same keys in an Endfield build', () => {
  const script = "import('./lib/cloud-account/data.ts').then(m => process.stdout.write(JSON.stringify(m.CLOUD_KEYS)))";
  const run = spawnSync(process.execPath, ['--import', 'tsx', '-e', script],
    { encoding: 'utf8', env: { ...process.env, NEXT_PUBLIC_ENDFIELD_EDITION: '1' } });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), CLOUD_KEYS);
  assert.ok(BACKUP_STORES.some(store => store.key === 'musicFavorites'));
  assert.ok(CLOUD_KEYS.every(key => !key.startsWith('endfield:')), CLOUD_KEYS.join(', '));
});

// The export reads the same library the restore writes, whichever edition the build is. Before,
// an Endfield build exported the Endfield favourites under the Arknights keys, so a restore
// replaced the Arknights playlists and favourites with them.
test('an export and restore in an Endfield build keep each music library where it was', () => {
  const script = `
    const { exportDataArchive, parseDataArchive } = await import('./lib/account/exportFiles.ts');
    const { applyBackup } = await import('./lib/account/backup.ts');
    const entries = new Map(Object.entries({
      musicFavorites: '["abcdefghijk"]',
      'arkpedia.music-playlists.v1': JSON.stringify([{ id: 'mine', name: 'Mine', tracks: ['lmnopqrstuv'] }]),
      'endfield:musicFavorites': '["zzzzzzzzzzz"]',
    }));
    const storage = { getItem: k => entries.get(k) ?? null, setItem: (k, v) => entries.set(k, String(v)), removeItem: k => entries.delete(k) };
    applyBackup(parseDataArchive(exportDataArchive(storage)), storage, null);
    process.stdout.write(JSON.stringify(Object.fromEntries(entries)));`;
  const run = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script],
    { encoding: 'utf8', env: { ...process.env, NEXT_PUBLIC_ENDFIELD_EDITION: '1' } });
  assert.equal(run.status, 0, run.stderr);
  const after = JSON.parse(run.stdout);
  assert.deepEqual(JSON.parse(after.musicFavorites), ['abcdefghijk']);
  assert.deepEqual(JSON.parse(after['arkpedia.music-playlists.v1']).map((p: { name: string }) => p.name), ['Favourites', 'Mine']);
  assert.equal(after['endfield:musicFavorites'], '["zzzzzzzzzzz"]');
});
