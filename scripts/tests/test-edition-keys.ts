import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { CLOUD_KEYS } from '../../lib/cloud-account/data';
import { BACKUP_STORES } from '../../lib/account/backup';
import { MUSIC_FAVORITES_KEY } from '../../lib/music/musicFavorites';
import { MUSIC_PLAYLISTS_KEY } from '../../lib/music/musicPlaylists';
import { MUSIC_RESUME_KEY } from '../../lib/music/musicResume';
import { MUSIC_DATA_SAVER_KEY } from '../../lib/music/musicPlayerContext';

// Readers' saved music lives under these exact strings; renaming one loses it in every browser.
// One Sound Archive since 2026-12-15: one library, under the names it always had.
test('the music library keeps its settings under the keys it always had', () => {
  assert.deepEqual(
    [MUSIC_FAVORITES_KEY, MUSIC_PLAYLISTS_KEY, MUSIC_RESUME_KEY, MUSIC_DATA_SAVER_KEY],
    ['musicFavorites', 'arkpedia.music-playlists.v1', 'arkpediaMusicResume', 'arkpediaMusicDataSaver']);
});

// The Endfield site's player (2026-12-14 to 2026-12-15) kept its lists under 'endfield:' names.
// Only the hand-over that carries them to www reads those names; no player code writes them.
test('only the hand-over names the Endfield player\'s keys', () => {
  const found: string[] = [];
  for (const dir of ['lib', 'components', 'pages', 'endfield/components', 'endfield/pages', 'endfield/views', 'endfield/lib']) {
    for (const rel of fs.readdirSync(dir, { recursive: true }) as string[]) {
      if (!/\.(tsx?|mjs)$/.test(rel)) continue;
      const file = path.join(dir, rel).replaceAll('\\', '/');
      const text = fs.readFileSync(file, 'utf8');
      if (/['"`]endfield:(?:music|arkpedia\.music|arkpediaMusic)/.test(text) || /musicKey\(/.test(text)) found.push(file);
    }
  }
  assert.deepEqual(found, []);
  assert.match(fs.readFileSync('lib/music/musicHandover.ts', 'utf8'), /ENDFIELD_LIBRARY_PREFIXES = \['endfield:', ''\]/);
});

// The backup, import, export and cloud save carry the one library by name, so the list is the
// same whichever edition the build is. Before, an Endfield build swapped in its own keys, and a
// save from one edition was an "unsupported field" to the other.
test('the cloud save and backup keep the same keys in an Endfield build', () => {
  const script = "import('./lib/cloud-account/data.ts').then(m => process.stdout.write(JSON.stringify(m.CLOUD_KEYS)))";
  const run = spawnSync(process.execPath, ['--import', 'tsx', '-e', script],
    { encoding: 'utf8', env: { ...process.env, NEXT_PUBLIC_ENDFIELD_EDITION: '1' } });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), CLOUD_KEYS);
  assert.ok(BACKUP_STORES.some(store => store.key === 'musicFavorites'));
  assert.ok(CLOUD_KEYS.every(key => !key.startsWith('endfield:')), CLOUD_KEYS.join(', '));
  // The retired Include Endfield stays, so a snapshot that holds it still validates.
  assert.ok(CLOUD_KEYS.includes('musicIncludeEndfield'));
  assert.ok(CLOUD_KEYS.includes('musicGames'));
});
