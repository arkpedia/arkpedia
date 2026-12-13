import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardEnv } from '@/lib/dashboard/access';
import { changedRecords } from '@/lib/i18n/review/overrides';
import { effectiveMessages } from '@/lib/i18n/languageModel';
import { readSiteText } from '@/lib/i18n/shippedSiteText';
import { readLanguagePack } from '@/lib/i18n/languageStore';
import { LANGUAGE_CODE } from '@/lib/i18n/languages';
import { starterLanguagePack } from '@/lib/i18n/starterPacks';

/**
 * One language's site text for a reader's browser: `?lang=ja`. A live language answers anyone;
 * one in preview answers only with `preview=1`, which is what Admin's preview link carries.
 * Anything else is a 404, and the page stays English.
 *
 * On a copy of the site with no account database a language cannot be live, so `preview=1`
 * answers from the AI translation shipped in the app: a language can be looked at there too.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const code = typeof req.query.lang === 'string' ? req.query.lang : '';
  if (!LANGUAGE_CODE.test(code)) return res.status(404).json({ error: 'No such language.' });
  const preview = req.query.preview === '1';
  const db = dashboardEnv().ARKPEDIA_ACCOUNTS_DB;
  const pack = db ? await readLanguagePack(db, code, preview ? ['preview', 'live'] : ['live'])
    : preview ? await readSiteText().then(({ messages }) => starterLanguagePack(code, effectiveMessages(messages, null))).catch(() => null) : null;
  if (pack && db) {
    const changed = await changedRecords(db, code);
    if (changed.length) pack.changedRecords = changed;
    pack.reporting = true;
  }
  return pack ? res.json(pack) : res.status(404).json({ error: 'No such language.' });
}
