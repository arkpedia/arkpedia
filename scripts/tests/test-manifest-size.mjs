import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { MANIFEST_WARNING_BYTES, MAX_MANIFEST_BYTES } from '../../lib/content/manifestLimit.mjs';
import { releaseManifest, stagingPointer } from '../../lib/content/deliveryManifest.mjs';
import { pageFilePath } from '../../lib/content/pagePaths.mjs';
import { manifestSize, manifestText } from '../content/manifest-text.mjs';

const file = path => ({ path, bytes: 2, sha256: createHash('sha256').update(path).digest('hex') });
const assets = Object.fromEntries(['image-assets', 'skin-assets', 'color-palette', 'voice-english', 'voice-japanese', 'voice-korean', 'voice-mandarin', 'voice-regional']
  .map(name => [`arkpedia-${name}`, 'a'.repeat(40)]));
const manifest = count => ({ schema: 2, release: 'b'.repeat(64), content: undefined, generator: 'c'.repeat(40), codeFingerprint: 'f'.repeat(64), assets, sourceHashes: {},
  pages: { '/operators': file(pageFilePath('/operators')) },
  files: Object.fromEntries(Array.from({ length: count }, (_, i) => [`enemy-text/é "${i}".json`, file(`public/enemy-text/é "${i}".json`)])) });

test('a published manifest is the same record, one entry to a line', () => {
  const value = manifest(3), text = manifestText(value);
  assert.deepEqual(JSON.parse(text), JSON.parse(JSON.stringify(value)));
  assert.equal(text.split('\n').filter(line => line.includes('"path":')).length, 4);
  assert.ok(text.endsWith('}\n') && text.length < JSON.stringify(value, null, 2).length);
});

test('the delivery reader takes a manifest past the old 5 MB, and none past the limit', () => {
  const large = Buffer.from(manifestText(manifest(36_000)));
  assert.ok(large.length > 5_000_000 && large.length < MAX_MANIFEST_BYTES, `${large.length}`);
  assert.equal(releaseManifest(large).objects.size, 36_001);
  assert.throws(() => releaseManifest(Buffer.alloc(MAX_MANIFEST_BYTES + 1)), /too large/);
  const pointer = { format: 1, manifestSha256: 'd'.repeat(64), revision: 'e'.repeat(40), release: 'b'.repeat(64), generation: 1 };
  assert.ok(stagingPointer({ ...pointer, manifestBytes: MAX_MANIFEST_BYTES }));
  assert.throws(() => stagingPointer({ ...pointer, manifestBytes: MAX_MANIFEST_BYTES + 1 }), /Invalid staging pointer/);
});

test('a manifest nearing the limit is warned about, and one past it is an error', () => {
  assert.deepEqual(manifestSize(MANIFEST_WARNING_BYTES), {});
  assert.match(manifestSize(MANIFEST_WARNING_BYTES + 1).warning, /8\.00 MB of the 10 MB/);
  assert.equal(manifestSize(MAX_MANIFEST_BYTES).error, undefined);
  assert.match(manifestSize(MAX_MANIFEST_BYTES + 1).error, /over the 10 MB/);
});

test('validate-release warns near the limit and stops a release past it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkpedia-manifest-'));
  try {
    fs.mkdirSync(path.join(root, 'release'));
    const validate = bytes => {
      const text = manifestText(manifest(1));
      fs.writeFileSync(path.join(root, 'release/manifest.json'), text + ' '.repeat(bytes - Buffer.byteLength(text)));
      return spawnSync(process.execPath, ['scripts/content/validate-release.mjs', root], { encoding: 'utf8' }).stderr;
    };
    assert.doesNotMatch(validate(1_000_000), /release manifest is/);
    assert.match(validate(MANIFEST_WARNING_BYTES + 1), /: ?.*8\.00 MB of the 10 MB the site reads/);
    assert.match(validate(MAX_MANIFEST_BYTES + 1), /Error: The release manifest is 10\.00 MB, over the 10 MB/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('no reader of the manifest has a limit of its own', () => {
  const files = execFileSync('git', ['ls-files', 'lib', 'scripts', 'workers', 'pages'], { encoding: 'utf8' }).split('\n')
    .filter(name => /\.(?:mjs|ts|tsx|js|cjs)$/.test(name) && !/\/tests\/|\.test\./.test(name));
  for (const name of files) for (const line of fs.readFileSync(name, 'utf8').split('\n')) {
    if (line.includes('manifest.json')) assert.doesNotMatch(line, /\d_000_000|\b[1-9]\d{6,}\b/, `${name}: use MAX_MANIFEST_BYTES`);
  }
});
