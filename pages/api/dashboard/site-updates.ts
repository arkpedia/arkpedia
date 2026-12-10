import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { deleteDraft, listDrafts, parseUpdate, publishDraft, readDraft, saveDraft, validUpdateId } from '@/lib/site-updates/store';
import { readLanguage } from '@/lib/i18n/languageStore';
import { contentTranslationsMissing, readContentTranslations, saveContentTranslations } from '@/lib/i18n/guideTextStore';
import { announcementDocument, announcementEdits, announcementLines, isAnnouncementLanguage } from '@/lib/site-updates/translations';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Update storage is unavailable.' });

  try {
    if (req.method === 'GET') {
      if (req.query.id === undefined) return res.json(await listDrafts(db));
      if (!validUpdateId(req.query.id)) return res.status(400).json({ error: 'Invalid update.' });
      const row = await readDraft(db, req.query.id);
      if (!row) return res.status(404).json({ error: 'Update not found.' });
      const { language } = req.query;
      if (language === undefined) return res.json(row);
      if (!isAnnouncementLanguage(language)) return res.status(400).json({ error: 'Choose a language.' });
      if (row.publishedAt === null || !await readLanguage(db, language)) return res.status(404).json({ error: 'Published announcement or language not found.' });
      res.setHeader('Cache-Control', 'private, no-store');
      const lines = await readContentTranslations(db, language, announcementDocument(row.id));
      return res.json({ lines: announcementLines(row, lines) });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).end();
    }
    if (!acceptDashboardWrite(env, req, res)) return;

    const { id, revision, action, content, language, edits: incoming } = req.body ?? {};
    if (action === 'translate') {
      if (!validUpdateId(id) || !isAnnouncementLanguage(language) || !Number.isSafeInteger(revision)) {
        return res.status(400).json({ error: 'Choose an announcement and language.' });
      }
      const update = await readDraft(db, id);
      if (update?.publishedAt == null) return res.status(404).json({ error: 'Published announcement not found.' });
      if (update.revision !== revision) return res.status(409).json({ error: 'This announcement changed. Reload before translating.' });
      const edits = announcementEdits(id, update, incoming);
      if (!edits) return res.status(400).json({ error: 'Check the translated fields and their lengths.' });
      const stored = await saveContentTranslations(db, language, edits, actor);
      if (stored === null) return res.status(404).json({ error: 'That language is no longer in the list.' });
      const lines = await readContentTranslations(db, language, announcementDocument(id));
      return res.json({ lines: announcementLines(update, lines) });
    }
    if (!Number.isSafeInteger(revision) || revision < 0 ||
        (action !== 'save' && action !== 'publish' && action !== 'delete') ||
        (id === null ? action !== 'save' || revision !== 0 : !validUpdateId(id))) {
      return res.status(400).json({ error: 'Invalid update revision.' });
    }
    if (action === 'delete') {
      const deleted = await deleteDraft(db, id, revision);
      return deleted ? res.json({ deleted: deleted.id })
        : res.status(409).json({ error: 'This update changed. Reload the draft before continuing.' });
    }
    let result;
    if (action === 'save') {
      let parsed;
      try { parsed = parseUpdate(content); }
      catch (error) { return res.status(400).json({ error: error instanceof Error ? error.message : 'Check the update.' }); }
      result = await saveDraft(db, id, revision, parsed, actor);
    } else {
      result = await publishDraft(db, id, revision, actor);
    }
    return result ? res.json(await readDraft(db, result.id))
      : res.status(409).json({ error: 'This update changed. Reload the draft before continuing.' });
  } catch (error) {
    if (contentTranslationsMissing(error)) return res.status(503).json({ error: 'Announcement translation storage is unavailable.' });
    return res.status(503).json({ error: 'Could not confirm the update. Reload to check.' });
  }
}
