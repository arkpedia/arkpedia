import { allowAccountRequest, accountLimited, archiveQuotaError } from './limits';
import { withApiMetrics } from '@/lib/server/apiMetrics';
import { fromNodeHeaders } from 'better-auth/node';
import { accountAuth, accountsEnv, type AccountsEnv } from './server';
import { materialKey } from '@/lib/account/endfieldMaterials';
import { loadoutKey } from '@/lib/account/endfieldLoadouts';
import { needsStoryReader } from '@/lib/account/readerStores';
import { READER_BOOKMARKS_KEY } from '@/lib/story/readerBookmarks';
import { BOARD_LIBRARY_KEY, TIER_LIST_KEY, CHART_KEY, ENDFIELD_TIER_KEY, ENDFIELD_CHART_KEY } from '@/lib/tier-list/boardKeys';
import { assertNoCredentials, GAME_KEYS, validateCloudData, type CloudData } from './data';
import { archiveStatements, readArchives } from './archive';
import type { AccountProfile } from './profile';
import { legacyArchives, mergePullArchives, parsePullArchives } from '@/lib/account/pullArchive';
import { compressStoredJson, decompressStoredJson, musicFavoritesJson } from './payloadCodec';

export interface CloudSave { syncReviewed: number; revision: number; archiveRevision: number; gameSync: number; historySync: number; personalSync: number; paused: number; payload: string; updatedAt: string }
export function createCloudAccountHandler(resolveEnv: () => AccountsEnv | null = accountsEnv) {
return withApiMetrics('cloud-account', async (req, res, metric) => {
  res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Vary', 'Cookie');
  metric.phase('app.configure');
  const env = resolveEnv();
  if (!env) return res.status(503).json({ error: 'Cloud accounts are not configured on this deployment.' });
  if (!['GET', 'PUT', 'POST', 'PATCH', 'DELETE'].includes(req.method ?? '')) { res.setHeader('Allow', 'GET, PUT, POST, PATCH, DELETE'); return res.status(405).end(); }
  if (req.method !== 'GET' && (req.headers.origin !== env.ARKPEDIA_AUTH_URL || !req.headers['content-type']?.startsWith('application/json'))) return res.status(403).json({ error: 'This request must come from Arkpedia.' });
  try {
    // The site probes on every cold load. A credential-free GET cannot have a session.
    metric.phase('auth.session');
    const session = req.method === 'GET' && !req.headers.cookie && !req.headers.authorization
      ? null : await accountAuth(env).api.getSession({ headers: fromNodeHeaders(req.headers) });
    const providers = [env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? 'google' : null, env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET ? 'discord' : null].filter(Boolean);
    if (!session) return res.status(401).json({ error: 'Sign in to Arkpedia to continue.', providers });
    const db = env.ARKPEDIA_ACCOUNTS_DB, userId = session.user.id;
    metric.phase('d1.limit');
    const limit = await allowAccountRequest(db, userId, req.method === 'GET' ? 'read' : req.method === 'DELETE' ? 'remove' : 'write');
    if (!limit.allowed) return accountLimited(res, limit.retryAfter);
    // Take the private snapshot in one D1 trip. Only first use needs a write.
    metric.phase('d1.snapshot');
    const selectSave = db.prepare('SELECT syncReviewed, revision, archiveRevision, gameSync, historySync, personalSync, paused, payload, updatedAt FROM cloud_save WHERE userId = ?').bind(userId);
    const [save, profiles, accounts] = await db.batch([
      selectSave,
      db.prepare('SELECT username, friendTag, friendServer, avatarId FROM arkpedia_profile WHERE userId = ?').bind(userId),
      ...(req.method === 'GET' ? [db.prepare('SELECT id, providerId FROM account WHERE userId = ?').bind(userId)] : []),
    ]);
    const profile = (profiles.results[0] as AccountProfile | undefined) ?? null;
    let row = save.results[0] as CloudSave | undefined;
    if (!row) {
      metric.phase('d1.create');
      // Another device may create the save first. Read its actual revision and choices.
      const [, created] = await db.batch<CloudSave>([
        db.prepare('INSERT INTO cloud_save (userId, personalSync, updatedAt) VALUES (?, 0, ?) ON CONFLICT(userId) DO NOTHING').bind(userId, new Date().toISOString()),
        selectSave,
      ]);
      row = created.results[0];
      if (!row) throw new Error('Missing save');
    }
    // Capture imports written by an older Worker between migration and deployment.
    // A snapshot is projected only after its history is durably merged in the same transaction.
    metric.phase('app.decode');
    let data = JSON.parse(decompressStoredJson(row.payload)) as CloudData;
    if (req.method === 'GET' && row.historySync && row.gameSync) {
      const legacy = legacyArchives(data.arkpediaAccount, data.arkpediaOtherAccounts);
      if (legacy.length) {
        const mutationId = crypto.randomUUID(), updatedAt = new Date().toISOString();
        const projected = validateCloudData(data, true, !!row.personalSync);
        const projectedJson = JSON.stringify(projected);
        metric.phase('d1.archive');
        const results = await db.batch([
          db.prepare('UPDATE cloud_save SET payload = ?, musicFavorites = ?, mutationId = ?, revision = revision + 1, archiveRevision = archiveRevision + 1, updatedAt = ? WHERE userId = ? AND revision = ? RETURNING userId').bind(compressStoredJson(projectedJson), musicFavoritesJson(projected), mutationId, updatedAt, userId, row.revision),
          ...archiveStatements(db, userId, mutationId, legacy),
        ]);
        if (results[0].results.length !== 1) return res.status(409).json({ error: 'Another device updated your archive. Retry sync; existing pulls are safe.' });
        data = projected;
        row = { ...row, payload: projectedJson, revision: row.revision + 1, archiveRevision: row.archiveRevision + 1, updatedAt };
      }
    }
    const saved = async (revision: number, archiveRevision: number, data: CloudData, personalSync: boolean, historySync: boolean, gameSync: boolean, paused: boolean, unchanged = false) => {
      if (historySync && !unchanged) metric.phase('d1.archive');
      return { syncReviewed: !!row.syncReviewed, revision, archiveRevision, data, personalSync, historySync, gameSync, paused, ...(unchanged ? { archivesUnchanged: true } : { archives: historySync ? await readArchives(db, userId) : [] }) };
    };
    if (req.method === 'GET') {
      const linkedAccounts = accounts.results as { id: string; providerId: string }[];
      return res.json({ user: { id: userId, name: profile?.username ?? '' }, profile, linkedAccounts,
        linkedProviders: linkedAccounts.map(p => p.providerId), providers, updatedAt: row.updatedAt,
        ...await saved(row.revision, row.archiveRevision, data, !!row.personalSync, !!row.historySync, !!row.gameSync, !!row.paused,
          req.headers['x-arkpedia-archive-owner'] === userId && req.headers['x-arkpedia-archive-revision'] === String(row.archiveRevision)) });
    }
    metric.phase('app.validate');
    if (req.body?.owner !== userId) return res.status(409).json({ error: 'Your signed-in account changed. Reload before syncing.' });
    const reviewing = req.method === 'PATCH' && req.body.syncReviewed === true;
    if (reviewing && (req.body.savingVersion !== 2 || ['personalSync', 'historySync', 'gameSync'].some(key => typeof req.body[key] !== 'boolean') || req.body.data !== undefined || req.body.archives !== undefined)) {
      return res.status(400).json({ error: 'Confirm all three saving choices before continuing.' });
    }
    const withdrawing = req.method === 'PATCH' && ['gameSync', 'historySync', 'personalSync'].some(key => req.body[key] === false) && !['gameSync', 'historySync', 'personalSync'].some(key => req.body[key] === true);
    if (!row.syncReviewed && !reviewing && req.method !== 'DELETE' && (!withdrawing || req.body.data !== undefined || req.body.archives !== undefined)) return res.status(428).json({ error: 'Choose what to sync before saving data to your account.' });
    if (!profile && req.method !== 'DELETE' && (reviewing || !withdrawing)) return res.status(428).json({ error: 'Choose your Arkpedia username before syncing.' });
    if (!Number.isSafeInteger(req.body?.revision) || req.body.revision < 0) return res.status(400).json({ error: 'A save revision is required.' });
    if (req.body.revision !== row.revision) return res.status(409).json({ error: 'Your cloud save changed on another device. Retry with its latest revision.' });
    let personalSync = !!row.personalSync, historySync = !!row.historySync, gameSync = !!row.gameSync;
    if (req.method === 'PATCH') {
      const keys = ['personalSync', 'historySync', 'gameSync'];
      if (!keys.some(key => Object.hasOwn(req.body, key)) || keys.some(key => Object.hasOwn(req.body, key) && typeof req.body[key] !== 'boolean')) return res.status(400).json({ error: 'Choose which data to save.' });
      personalSync = req.body.personalSync ?? personalSync; historySync = req.body.historySync ?? historySync; gameSync = req.body.gameSync ?? gameSync;
      // Older open tabs offered one imported-data choice, explicitly including history.
      if (req.body.savingVersion !== 2 && typeof req.body.gameSync === 'boolean' && req.body.historySync === undefined) historySync = req.body.gameSync;
      data = validateCloudData(Object.fromEntries(Object.entries(data).filter(([key]) => GAME_KEYS.has(key) ? gameSync : personalSync)), gameSync, personalSync);
    } else if (req.method === 'DELETE') { data = {}; gameSync = false; historySync = false; }
    else if (req.method === 'PUT') {
      // PUT replaces the whole snapshot. Only a client that knows about each
      // generation of personal stores may delete them by omission.
      if (req.body.storyReader !== true && needsStoryReader(data)) {
        return res.status(428).json({ error: 'Reload Arkpedia before syncing saved lines, map bookmarks and reader preferences.' });
      }
      if (req.body.readerBookmarks !== true && READER_BOOKMARKS_KEY in data && !Object.hasOwn(req.body.data ?? {}, READER_BOOKMARKS_KEY)) {
        return res.status(428).json({ error: 'Reload Arkpedia to sync your reader bookmarks.' });
      }
      if (req.body.endfieldMaterials !== true && materialKey in data && !Object.hasOwn(req.body.data ?? {}, materialKey)) {
        return res.status(428).json({ error: 'Reload Arkpedia to sync your Endfield material plans.' });
      }
      if (req.body.endfieldLoadouts !== true && loadoutKey in data && !Object.hasOwn(req.body.data ?? {}, loadoutKey)) {
        return res.status(428).json({ error: 'Reload Arkpedia to sync your Endfield loadouts.' });
      }
      if (req.body.boardLibrary !== true && [BOARD_LIBRARY_KEY, TIER_LIST_KEY, CHART_KEY].some(key => key in data && !Object.hasOwn(req.body.data ?? {}, key))) {
        return res.status(428).json({ error: 'Reload Arkpedia to sync your saved boards.' });
      }
      if (req.body.endfieldBoards !== true && [ENDFIELD_TIER_KEY, ENDFIELD_CHART_KEY].some(key => key in data && !Object.hasOwn(req.body.data ?? {}, key))) {
        return res.status(428).json({ error: 'Reload Arkpedia to sync your Endfield tier list and chart.' });
      }
      try { data = validateCloudData(req.body.data, gameSync, personalSync); }
      catch (error) { return res.status(400).json({ error: (error as Error).message }); }
    }
    if (req.method === 'POST' && (!historySync || row.paused)) return res.status(403).json({ error: 'Enable pull-history saving and resume cloud saving first.' });
    const mutationId = crypto.randomUUID(), updatedAt = new Date().toISOString();
    const paused = req.method === 'DELETE' ? true : req.method === 'PUT' ? false : !!row.paused;
    const statements = [];
    if (!historySync) statements.push(db.prepare('DELETE FROM pull_archive_account WHERE userId = ? AND EXISTS (SELECT 1 FROM cloud_save WHERE userId = ? AND mutationId = ?)').bind(userId, userId, mutationId));
    let archiveInput = req.body.archives;
    try {
      if (archiveInput !== undefined) { assertNoCredentials(archiveInput); archiveInput = parsePullArchives(archiveInput); }
      if (req.method === 'PUT' && historySync && gameSync) {
        const legacy = legacyArchives(req.body.data?.arkpediaAccount, req.body.data?.arkpediaOtherAccounts);
        if (legacy.length) archiveInput = mergePullArchives(archiveInput ?? [], legacy);
      }
    } catch (error) { return res.status(400).json({ error: (error as Error).message }); }
    if (archiveInput !== undefined) {
      if (!historySync || paused) return res.status(403).json({ error: 'Saving pull history requires your permission.' });
      try {
        assertNoCredentials(archiveInput);
        if (new TextEncoder().encode(JSON.stringify(archiveInput)).length > 900_000) throw new Error('Archive upload is too large. Send smaller batches; existing cloud history is unchanged.');
        statements.push(...archiveStatements(db, userId, mutationId, archiveInput));
      } catch (error) { return res.status(400).json({ error: (error as Error).message }); }
    }
    const archiveRevision = row.archiveRevision + (archiveInput !== undefined || historySync !== !!row.historySync || req.method === 'DELETE' ? 1 : 0);
    statements.unshift(db.prepare('UPDATE cloud_save SET payload = ?, musicFavorites = ?, personalSync = ?, historySync = ?, gameSync = ?, paused = ?, syncReviewed = ?, mutationId = ?, revision = revision + 1, archiveRevision = ?, updatedAt = ? WHERE userId = ? AND revision = ? RETURNING userId')
      .bind(compressStoredJson(JSON.stringify(data)), musicFavoritesJson(data), personalSync ? 1 : 0, historySync ? 1 : 0, gameSync ? 1 : 0, paused ? 1 : 0, reviewing ? 1 : row.syncReviewed, mutationId, archiveRevision, updatedAt, userId, row.revision));
    metric.phase('d1.write');
    const results = await db.batch(statements);
    // Consent withdrawal can cascade into replay deletions and quota updates.
    // Only the directly updated cloud_save row determines whether this CAS won.
    if (results[0].results.length !== 1) return res.status(409).json({ error: 'Your cloud save changed on another device. Retry with its latest revision.' });
    if (reviewing) row.syncReviewed = 1;
    return res.json({ ...await saved(row.revision + 1, archiveRevision, data, personalSync, historySync, gameSync, paused), updatedAt });
  } catch (error) {
    metric.failed(error);
    if (archiveQuotaError(error)) return res.status(413).json({ error: 'Your cloud pull archive has reached its storage limit. Export a backup before clearing cloud history; existing saves and browser data are unchanged.' });
    return res.status(503).json({ error: 'Your cloud save is temporarily unavailable. Your browser data has not been changed.' }); }
});
}
