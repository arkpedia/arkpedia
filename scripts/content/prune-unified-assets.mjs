// Fail-closed retention pruner for arkpedia-public-assets-direct.
// Preserves all explicitly kept pins, recent rollback revisions, and every
// physical media revision referenced via native reuse maps (baseRevision/overrides/files).
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COMMIT, REPOSITORIES, indexKey, objectKey, readyKey } from '../../workers/assets/contract.mjs';
import { MAX_READY_BYTES, validateReadiness } from '../../lib/assets/mediaReadiness.mjs';
import { boundedMap } from './mirror-github-assets.mjs';
import { INVENTORY_KEY, NATIVE_BUCKET, NATIVE_REPOSITORIES, acquireNativeLease, inventoryPartition, nativePublisherClient, nativeStore } from './native-assets.mjs';

const readyPath = (repository, revision) => repository === 'arkpedia-data' ? readyKey(repository, revision) : `__ready/${repository}/${revision}`;
const parseReceipt = (bytes, repository, revision) => {
  assert.ok(bytes.length <= MAX_READY_BYTES, 'Oversized unified readiness receipt');
  return validateReadiness(JSON.parse(bytes), repository, revision);
};

function addPhysicalMediaRefs(receipt, retainedPhysical) {
  retainedPhysical.add(receipt.revision);
  if (!receipt.native) return;
  if (receipt.native.baseRevision) retainedPhysical.add(receipt.native.baseRevision);
  for (const rev of Object.values(receipt.native.overrides || {})) retainedPhysical.add(rev);
  for (const rev of Object.keys(receipt.native.files || {})) retainedPhysical.add(rev);
}

/** Plan safe retention pruning. Never deletes any revision referenced by keepPins,
 * recentDataCount newest arkpedia-data releases, minAgeMs grace window, or native
 * reuse maps of any retained media revision. Fails closed on missing/corrupt kept receipts. */
export async function planPruneUnifiedAssets(destination, {
  keepPins = [],
  recentDataCount = 10,
  minAgeMs = 7 * 24 * 60 * 60_000,
  pruneDataBlobs = false,
  now = Date.now(),
} = {}) {
  assert.ok(Array.isArray(keepPins) && keepPins.length > 0, 'At least one explicit keep-pin is required');
  assert.ok(Number.isInteger(recentDataCount) && recentDataCount >= 1, 'recentDataCount must be >= 1');
  assert.ok(Number.isFinite(minAgeMs) && minAgeMs >= 0, 'minAgeMs must be >= 0');
  for (const pin of keepPins) {
    assert.ok(REPOSITORIES.has(pin?.repository) && COMMIT.test(pin?.revision || ''), `Invalid keep-pin: ${JSON.stringify(pin)}`);
  }

  const existing = await destination.list('');
  const cutoff = now - minAgeMs;

  // 1. Collect all arkpedia-data receipts sorted newest-first.
  const dataReceipts = [];
  for (const [key, item] of existing) {
    const match = /^github-v1\/ready\/arkpedia-data\/([a-f0-9]{40})\.json$/.exec(key);
    if (match) dataReceipts.push({ revision: match[1], key, modifiedAt: item.modifiedAt ?? 0, bytes: item.bytes });
  }
  dataReceipts.sort((a, b) => b.modifiedAt - a.modifiedAt || b.revision.localeCompare(a.revision));

  const retainedData = new Set();
  for (const pin of keepPins) if (pin.repository === 'arkpedia-data') retainedData.add(pin.revision);
  for (const entry of dataReceipts.slice(0, recentDataCount)) retainedData.add(entry.revision);
  for (const entry of dataReceipts) if (entry.modifiedAt >= cutoff) retainedData.add(entry.revision);

  // 2. Walk every retained arkpedia-data receipt (fail closed if missing/corrupt).
  const retainedMediaReceipts = new Map([...NATIVE_REPOSITORIES].map(r => [r, new Set()]));
  for (const pin of keepPins) {
    if (pin.repository !== 'arkpedia-data') retainedMediaReceipts.get(pin.repository).add(pin.revision);
  }
  const retainedDataParsed = new Map();
  await boundedMap([...retainedData], 8, async revision => {
    const key = readyPath('arkpedia-data', revision);
    assert.ok(existing.has(key), `Missing kept arkpedia-data receipt: ${revision}`);
    const parsed = parseReceipt(await destination.get(key, MAX_READY_BYTES), 'arkpedia-data', revision);
    retainedDataParsed.set(revision, parsed);
    for (const ref of parsed.references || []) {
      if (NATIVE_REPOSITORIES.has(ref.repository)) retainedMediaReceipts.get(ref.repository).add(ref.revision);
    }
  });

  // Also retain any media receipt newer than cutoff.
  for (const [key, item] of existing) {
    const match = /^__ready\/([^/]+)\/([a-f0-9]{40})$/.exec(key);
    if (match && NATIVE_REPOSITORIES.has(match[1]) && (item.modifiedAt ?? 0) >= cutoff) {
      retainedMediaReceipts.get(match[1]).add(match[2]);
    }
  }

  // 3. Walk every retained media receipt to compute the full physical revision closure.
  const retainedPhysicalMedia = new Map([...NATIVE_REPOSITORIES].map(r => [r, new Set()]));
  for (const [repo, revisions] of retainedMediaReceipts) {
    await boundedMap([...revisions], 8, async revision => {
      const key = readyPath(repo, revision);
      assert.ok(existing.has(key), `Missing kept media receipt: ${repo}/${revision}`);
      const parsed = parseReceipt(await destination.get(key, MAX_READY_BYTES), repo, revision);
      addPhysicalMediaRefs(parsed, retainedPhysicalMedia.get(repo));
    });
  }

  // 4. Optionally compute referenced CAS JSON blobs if --prune-data-blobs is enabled.
  let referencedDataBlobs = null;
  if (pruneDataBlobs) {
    referencedDataBlobs = new Set();
    const indexKeys = [];
    for (const [revision, parsed] of retainedDataParsed) {
      for (const shard of Object.keys(parsed.shards || {})) {
        const key = indexKey('arkpedia-data', revision, shard);
        assert.ok(existing.has(key), `Missing kept data index: ${key}`);
        indexKeys.push(key);
      }
    }
    await boundedMap(indexKeys, 8, async key => {
      const entries = JSON.parse(await destination.get(key, 5_000_000));
      for (const item of Object.values(entries)) referencedDataBlobs.add(objectKey(item.sha));
    });
  }

  // 5. Partition keys into receiptDeletes (deleted FIRST) and objectDeletes (deleted SECOND).
  const receiptDeletes = [];
  const objectDeletes = [];
  let reclaimBytes = 0;
  let totalBytes = 0;
  const remainingPrefixBytes = {};

  for (const [key, item] of existing) {
    totalBytes += item.bytes;
    const isFresh = (item.modifiedAt ?? 0) >= cutoff;
    let prune = false;
    let isReceipt = false;

    if (!isFresh) {
      const dataReady = /^github-v1\/ready\/arkpedia-data\/([a-f0-9]{40})\.json$/.exec(key);
      const dataIndex = /^github-v1\/indexes\/arkpedia-data\/([a-f0-9]{40})\/[a-f0-9]{64}\.json$/.exec(key);
      const mediaReady = /^__ready\/([^/]+)\/([a-f0-9]{40})$/.exec(key);
      const mediaObj = /^arkpedia\/([^/]+)\/([a-f0-9]{40})\/.+$/.exec(key);

      if (dataReady) {
        prune = !retainedData.has(dataReady[1]);
        isReceipt = true;
      } else if (dataIndex) {
        prune = !retainedData.has(dataIndex[1]);
      } else if (mediaReady && NATIVE_REPOSITORIES.has(mediaReady[1])) {
        const repo = mediaReady[1], rev = mediaReady[2];
        prune = !retainedMediaReceipts.get(repo).has(rev) && !retainedPhysicalMedia.get(repo).has(rev);
        isReceipt = true;
      } else if (mediaObj && NATIVE_REPOSITORIES.has(mediaObj[1])) {
        const repo = mediaObj[1], rev = mediaObj[2];
        prune = !retainedPhysicalMedia.get(repo).has(rev);
      } else if (referencedDataBlobs && /^github-v1\/objects\/[a-f0-9]{40}$/.test(key)) {
        prune = !referencedDataBlobs.has(key);
      }
    }

    if (prune) {
      (isReceipt ? receiptDeletes : objectDeletes).push(key);
      reclaimBytes += item.bytes;
    } else {
      const partition = inventoryPartition(key);
      remainingPrefixBytes[partition] = (remainingPrefixBytes[partition] || 0) + item.bytes;
    }
  }

  return {
    receiptDeletes,
    objectDeletes,
    remainingPrefixBytes,
    summary: {
      totalObjects: existing.size,
      totalBytes,
      deleteReceiptObjects: receiptDeletes.length,
      deleteAssetObjects: objectDeletes.length,
      deleteObjects: receiptDeletes.length + objectDeletes.length,
      reclaimBytes,
      remainingBytes: totalBytes - reclaimBytes,
      retainedDataRevisions: retainedData.size,
      retainedPhysicalMediaRevisions: Object.fromEntries([...retainedPhysicalMedia].map(([r, s]) => [r, s.size])),
    },
  };
}

export async function applyPruneUnifiedAssets(plan, destination) {
  assert.ok(typeof destination.deleteBatch === 'function', 'Destination store does not support deletion');
  // Delete unreferenced receipts BEFORE their unreferenced assets so an
  // interrupted prune can never leave a half-deleted revision with a live receipt.
  let deleted = 0;
  if (plan.receiptDeletes.length) deleted += await destination.deleteBatch(plan.receiptDeletes);
  if (plan.objectDeletes.length) deleted += await destination.deleteBatch(plan.objectDeletes);
  if (typeof destination.putControl === 'function') {
    const body = Buffer.from(JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      prefixBytes: plan.remainingPrefixBytes,
    }));
    await destination.putControl(INVENTORY_KEY, body);
  }
  return { deleted };
}

export async function main(args = process.argv.slice(2), { createClient = nativePublisherClient, log = console.log } = {}) {
  const options = {};
  for (const arg of args) {
    const [key, ...value] = arg.split('=');
    assert.ok(['--apply', '--prune-data-blobs', '--keep-pins', '--recent-data', '--min-age-days', '--report'].includes(key) && !(key in options), 'Unknown or duplicate prune option');
    assert.ok(key === '--apply' || key === '--prune-data-blobs' ? !value.length : value.join('='), 'Invalid prune option');
    options[key] = value.join('=');
  }
  assert.ok(options['--keep-pins'], 'Explicit --keep-pins=<file> is required');
  const keepPins = JSON.parse(await readFile(options['--keep-pins'], 'utf8'));
  const recentDataCount = options['--recent-data'] ? Number(options['--recent-data']) : 10;
  const minAgeMs = (options['--min-age-days'] ? Number(options['--min-age-days']) : 7) * 24 * 60 * 60_000;
  const operations = { inventoryListRequests: 0, receiptReads: 0 };
  const client = createClient();
  let lease, heartbeat;
  try {
    if ('--apply' in options) {
      lease = await acquireNativeLease(client, { operations });
      heartbeat = setInterval(() => { lease.renew().catch(() => {}); }, 60_000);
      heartbeat.unref();
    }
    const destination = lease?.destination || nativeStore(client, NATIVE_BUCKET, operations);
    const plan = await planPruneUnifiedAssets(destination, {
      keepPins,
      recentDataCount,
      minAgeMs,
      pruneDataBlobs: '--prune-data-blobs' in options,
    });
    let applied = false;
    let deleted = 0;
    if (lease) {
      lease.assertValid();
      ({ deleted } = await applyPruneUnifiedAssets(plan, destination));
      lease.assertValid();
      applied = true;
    }
    const output = { observedAt: new Date().toISOString(), applied, deleted, ...operations, ...plan.summary };
    log(JSON.stringify(output, null, 2));
    if (options['--report']) await writeFile(options['--report'], JSON.stringify(output, null, 2));
  } finally {
    clearInterval(heartbeat);
    try { await lease?.release(); } finally { client.destroy(); }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
