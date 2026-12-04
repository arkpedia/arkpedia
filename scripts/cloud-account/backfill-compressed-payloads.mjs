/**
 * Resumable D1 backfill for compressed `auto_deploy.payload` and `cloud_save.payload`.
 *
 * Requires migration 0040 (`musicFavorites` column + `auto_deploy_summary` trigger guards)
 * to already be applied on the target D1 database.
 *
 * Usage:
 *   node scripts/cloud-account/backfill-compressed-payloads.mjs arkpedia-prod-accounts [--table=both|auto_deploy|cloud_save] [--batch-size=50] [--dry-run]
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, strToU8 } from 'fflate';

const GZ_PREFIX = 'gz:';
const MIN_BYTES = 256;
const DATABASES = new Set(['arkpedia-prod-accounts', 'arkpedia-preview-accounts']);
const TABLES = new Set(['both', 'auto_deploy', 'cloud_save']);

function parseArgs(argv) {
  let database = null;
  let table = 'both';
  let batchSize = null;
  let dryRun = false;
  for (const arg of argv) {
    if (!arg.startsWith('--') && !database) { database = arg; continue; }
    if (arg === '--dry-run') { dryRun = true; continue; }
    const [flag, ...rest] = arg.split('=');
    const val = rest.join('=');
    if (flag === '--table' && TABLES.has(val)) { table = val; continue; }
    if (flag === '--batch-size' && /^\d+$/.test(val) && Number(val) >= 1 && Number(val) <= 250) { batchSize = Number(val); continue; }
    throw new Error(`Invalid argument: ${arg}`);
  }
  if (!database || !DATABASES.has(database)) {
    throw new Error('Specify target database: arkpedia-prod-accounts or arkpedia-preview-accounts');
  }
  return { database, table, batchSize, dryRun };
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite SQL numeric literal');
    return String(value);
  }
  return `'${String(value).replaceAll("'", "''")}'`;
}

function compressIfSmaller(json) {
  if (typeof json !== 'string' || json.startsWith(GZ_PREFIX) || json.length < MIN_BYTES) return json;
  const encoded = GZ_PREFIX + Buffer.from(gzipSync(strToU8(json), { level: 6 })).toString('base64');
  return encoded.length < json.length ? encoded : json;
}

function runD1Command(database, sql) {
  const out = execFileSync('npx', [
    '--no-install', 'wrangler', 'd1', 'execute', database,
    '--remote', '--config', 'wrangler.jsonc', `--command=${sql}`, '--json',
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
  const parsed = JSON.parse(out);
  if (!Array.isArray(parsed) || !parsed.every(s => s.success)) {
    throw new Error(`D1 query failed: ${out.slice(0, 500)}`);
  }
  return parsed;
}

async function runD1File(database, sql) {
  const dir = await mkdtemp(join(tmpdir(), 'arkpedia-d1-backfill-'));
  const filePath = join(dir, 'batch.sql');
  try {
    await writeFile(filePath, sql, 'utf8');
    const out = execFileSync('npx', [
      '--no-install', 'wrangler', 'd1', 'execute', database,
      '--remote', '--config', 'wrangler.jsonc', `--file=${filePath}`, '--json',
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 120_000 });
    const parsed = JSON.parse(out);
    if (!Array.isArray(parsed) || !parsed.every(s => s.success)) {
      throw new Error(`D1 batch write failed: ${out.slice(0, 500)}`);
    }
    return parsed.reduce((sum, s) => sum + (s.meta?.changes ?? 0), 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function backfillAutoDeploy(database, batchSize, dryRun) {
  let cursor = null;
  let batches = 0, inspected = 0, compressed = 0, bytesBefore = 0, bytesAfter = 0;
  for (;;) {
    const whereCursor = cursor
      ? ` AND (userId > ${sqlLiteral(cursor.userId)} OR (userId = ${sqlLiteral(cursor.userId)} AND namespace > ${sqlLiteral(cursor.namespace)}) OR (userId = ${sqlLiteral(cursor.userId)} AND namespace = ${sqlLiteral(cursor.namespace)} AND stageId > ${sqlLiteral(cursor.stageId)}))`
      : '';
    const selectSql = `SELECT userId, namespace, stageId, hash, payload FROM auto_deploy WHERE substr(payload, 1, 3) != 'gz:' AND length(payload) >= ${MIN_BYTES}${whereCursor} ORDER BY userId, namespace, stageId LIMIT ${batchSize};`;
    const rows = runD1Command(database, selectSql)[0]?.results ?? [];
    if (!rows.length) break;

    batches++;
    const updates = [];
    for (const row of rows) {
      inspected++;
      const nextPayload = compressIfSmaller(row.payload);
      bytesBefore += row.payload.length;
      bytesAfter += nextPayload.length;
      if (nextPayload !== row.payload) {
        compressed++;
        updates.push(`UPDATE auto_deploy SET payload = ${sqlLiteral(nextPayload)} WHERE userId = ${sqlLiteral(row.userId)} AND namespace = ${sqlLiteral(row.namespace)} AND stageId = ${sqlLiteral(row.stageId)} AND hash = ${sqlLiteral(row.hash)};`);
      }
    }
    const last = rows[rows.length - 1];
    cursor = { userId: last.userId, namespace: last.namespace, stageId: last.stageId };

    let written = 0;
    if (!dryRun && updates.length) {
      written = await runD1File(database, updates.join('\n'));
    }
    console.log(JSON.stringify({ table: 'auto_deploy', batch: batches, fetched: rows.length, updates: updates.length, written: dryRun ? 0 : written, inspected, compressed, bytesBefore, bytesAfter, dryRun }));
  }
}

async function backfillCloudSave(database, batchSize, dryRun) {
  let lastUserId = null;
  let batches = 0, inspected = 0, compressed = 0, bytesBefore = 0, bytesAfter = 0;
  for (;;) {
    const whereCursor = lastUserId !== null ? ` AND userId > ${sqlLiteral(lastUserId)}` : '';
    const selectSql = `SELECT userId, revision, payload FROM cloud_save WHERE substr(payload, 1, 3) != 'gz:' AND length(payload) >= ${MIN_BYTES}${whereCursor} ORDER BY userId LIMIT ${batchSize};`;
    const rows = runD1Command(database, selectSql)[0]?.results ?? [];
    if (!rows.length) break;

    batches++;
    const updates = [];
    for (const row of rows) {
      inspected++;
      const nextPayload = compressIfSmaller(row.payload);
      bytesBefore += row.payload.length;
      bytesAfter += nextPayload.length;
      let musicFavorites = null;
      try {
        const parsed = JSON.parse(row.payload);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.musicFavorites)) {
          musicFavorites = JSON.stringify(parsed.musicFavorites);
        }
      } catch {
        throw new Error(`Invalid JSON in cloud_save for userId=${row.userId}`);
      }
      if (nextPayload !== row.payload) {
        compressed++;
        // Fresh mutationId prevents 0003 legacy_cloud_game_consent trigger from wiping pull_archive_account for gameSync=0, historySync=1 users.
        const mutationId = randomUUID();
        updates.push(`UPDATE cloud_save SET payload = ${sqlLiteral(nextPayload)}, musicFavorites = ${sqlLiteral(musicFavorites)}, mutationId = ${sqlLiteral(mutationId)} WHERE userId = ${sqlLiteral(row.userId)} AND revision = ${sqlLiteral(row.revision)};`);
      }
    }
    lastUserId = rows[rows.length - 1].userId;

    let written = 0;
    if (!dryRun && updates.length) {
      written = await runD1File(database, updates.join('\n'));
    }
    console.log(JSON.stringify({ table: 'cloud_save', batch: batches, fetched: rows.length, updates: updates.length, written: dryRun ? 0 : written, inspected, compressed, bytesBefore, bytesAfter, dryRun }));
  }
}

async function main() {
  const { database, table, batchSize, dryRun } = parseArgs(process.argv.slice(2));
  if (table === 'both' || table === 'auto_deploy') {
    await backfillAutoDeploy(database, batchSize ?? 50, dryRun);
  }
  if (table === 'both' || table === 'cloud_save') {
    await backfillCloudSave(database, batchSize !== null ? Math.min(batchSize, 20) : 20, dryRun);
  }
}

main().catch(error => {
  console.error(error?.message || String(error));
  process.exitCode = 1;
});
