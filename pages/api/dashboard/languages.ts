import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import inlineText from '@/lib/i18n/inline-text-count.json';
import { aiFillCount, LANGUAGE_STATUSES, languageRows, languageSummary, plannedEdits, plannedImport, validLanguage,
  type IncomingEdit, type LanguageDetail, type LanguagesAnswer, type SiteLanguage } from '@/lib/i18n/languageModel';
import { addLanguage, currentMessages, languagesMissing, readAllTranslations, readLanguage, readLanguages, readTranslations,
  removeLanguage, saveTranslations, updateLanguage } from '@/lib/i18n/languageStore';
import { readSiteText } from '@/lib/i18n/shippedSiteText';
import { readShippedTable } from '@/lib/content/shippedTable';
import { languageGlossary, type GameTerms } from '@/lib/i18n/gameTermCheck';
import { starterEdits, starterEntries } from '@/lib/i18n/starterPacks';
import type { D1Database } from '@cloudflare/workers-types';

const areas = Object.entries(inlineText.byFolder as Record<string, number>).map(([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count);
const frame = { messages: 0, inline: inlineText.total, areas };
/** The catalogues' English as shipped (lib/i18n/shippedSiteText.ts): this route never imports them. */
const messagesNow = async (db: D1Database) => currentMessages(db, (await readSiteText()).messages);

async function list(db: D1Database): Promise<LanguagesAnswer> {
  const [languages, text, messages, { features }] = await Promise.all([readLanguages(db), readAllTranslations(db), messagesNow(db), readSiteText()]);
  return { ...frame, features, available: true, messages: messages.length, languages: languages.map(language => languageSummary(language, messages, text.get(language.code) ?? [])) };
}

async function detail(db: D1Database, code: string): Promise<LanguageDetail | null> {
  const [language, rows, messages] = await Promise.all([readLanguage(db, code), readTranslations(db, code), messagesNow(db)]);
  if (!language) return null;
  const glossary = await readShippedTable<GameTerms>('game-terms.json').then(all => languageGlossary(all, code)).catch(() => null);
  return { language: languageSummary(language, messages, rows), rows: languageRows(messages, rows), aiFill: aiFillCount(messages, rows, await starterEntries(code, messages)),
    glossary: glossary && Object.keys(glossary.terms).length ? glossary : null };
}

const MAX_EDITS = 500;
const MAX_IMPORT = 5000;
const text = (value: unknown): value is string => typeof value === 'string';

/**
 * Admin's Languages view: the languages with how far each has come, one language's text, and
 * every change to either. The answer to a change is the state it left, which is what the view
 * announces from.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Language storage is unavailable.' });
  try {
    if (req.method === 'GET') {
      if (!text(req.query.language)) return res.json(await list(db));
      const found = await detail(db, req.query.language);
      return found ? res.json(found) : res.status(404).json({ error: 'That language is not in the list any more.' });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).end();
    }
    if (!acceptDashboardWrite(env, req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const messages = await messagesNow(db);
    const hashes = new Map(messages.map(message => [message.key, message.hash]));

    if (body.action === 'add') {
      const wantsStarter = body.starter === true;
      if (!validLanguage(body)) return res.status(400).json({ error: 'Check the language code and both names.' });
      const starter = wantsStarter ? await starterEdits(body.code, messages) : [];
      const created = await addLanguage(db, { code: body.code, name: body.name, nativeName: body.nativeName }, actor, starter, hashes);
      return created ? res.status(201).json(await detail(db, created.code)) : res.status(409).json({ error: 'That language is already in the list.' });
    }
    if (body.action === 'update') {
      const language = body.language as SiteLanguage | undefined;
      if (!validLanguage(language) || !LANGUAGE_STATUSES.includes(language.status) || !Number.isSafeInteger(language.position) || !Number.isSafeInteger(language.revision)) {
        return res.status(400).json({ error: 'Check the language\'s names and who can read it.' });
      }
      const saved = await updateLanguage(db, language, actor);
      return saved ? res.json(await detail(db, saved.code)) : res.status(409).json({ error: 'Another editor changed this language. Reload before trying again.' });
    }
    if (body.action === 'remove') {
      if (!text(body.code) || !Number.isSafeInteger(body.revision)) return res.status(400).json({ error: 'Name the language to remove.' });
      return await removeLanguage(db, body.code, body.revision as number) ? res.json({ removed: body.code })
        : res.status(409).json({ error: 'Another editor changed this language. Reload before trying again.' });
    }
    if (body.action === 'save' || body.action === 'import' || body.action === 'fill') {
      if (!text(body.code)) return res.status(400).json({ error: 'Name the language.' });
      const stored = await readTranslations(db, body.code);
      let planned: { edits: Parameters<typeof saveTranslations>[2]; refused: { key: string; problem: string }[]; kept?: number };
      if (body.action === 'save') {
        const incoming = body.edits as IncomingEdit[] | undefined;
        if (!Array.isArray(incoming) || incoming.length > MAX_EDITS || !incoming.every(edit => edit && text(edit.key) && (edit.value === null || text(edit.value)))) {
          return res.status(400).json({ error: `Send at most ${MAX_EDITS} changes at once.` });
        }
        planned = plannedEdits(messages, stored, incoming);
        // A save is what the editor sees on screen: one bad line stops it, and names the line.
        if (planned.refused.length) return res.status(400).json({ error: 'Some translations do not fit their English.', refused: planned.refused });
      } else if (body.action === 'fill') {
        // The AI translation shipped with the app, for what this language still lacks: text
        // added to the layer after the language was made. A translation that stands is kept.
        const entries = await starterEntries(body.code, messages);
        if (!entries) return res.status(400).json({ error: 'No AI translation is shipped for this language.' });
        planned = plannedImport(messages, stored, entries, 'ai');
      } else {
        const entries = body.entries as Record<string, unknown> | undefined;
        if (!entries || typeof entries !== 'object' || Array.isArray(entries) || Object.keys(entries).length > MAX_IMPORT || (body.as !== 'ai' && body.as !== 'reviewed')) {
          return res.status(400).json({ error: 'The file is not a list of translations by message.' });
        }
        planned = plannedImport(messages, stored, entries, body.as);
      }
      if (planned.edits.length && !await saveTranslations(db, body.code, planned.edits, hashes, actor)) {
        return res.status(404).json({ error: 'That language is not in the list any more.' });
      }
      const found = await detail(db, body.code);
      return found ? res.json({ ...found, stored: planned.edits.length, refused: planned.refused, kept: planned.kept ?? 0 })
        : res.status(404).json({ error: 'That language is not in the list any more.' });
    }
    return res.status(400).json({ error: 'Unknown change.' });
  } catch (error) {
    // Before migration 0043 the view explains itself instead of failing.
    if (languagesMissing(error)) return req.method === 'GET' ? res.json({ ...frame, features: (await readSiteText().catch(() => null))?.features ?? [], available: false, languages: [] } satisfies LanguagesAnswer) : res.status(503).json({ error: 'The language tables are not in this database yet.' });
    return res.status(503).json({ error: 'Language storage is unavailable.' });
  }
}
