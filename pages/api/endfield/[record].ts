import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { readReleaseSource } from '@/lib/content/release';
import { publicRead } from '@/lib/edition/liveApi';

/**
 * Arkpedia Endfield's news and its banners and events, as the published data release has them.
 *
 * The Endfield site is a static export, so what it was built with stands until its next deploy.
 * Its pages draw that at once and then ask here (endfield/lib/live.ts), which is how a new post or
 * banner shows without a deploy. The importer writes both records (arkpedia-data,
 * docs/importer.md), within the hour of a new official post.
 */
const RECORDS: Record<string, { file: string; maxBytes: number }> = {
  news: { file: 'endfield-news.json', maxBytes: 2_000_000 },
  events: { file: 'endfield-events.json', maxBytes: 4_000_000 },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  const name = String(req.query.record);
  const record = Object.hasOwn(RECORDS, name) ? RECORDS[name] : undefined;
  if (!record) { res.setHeader('Cache-Control', 'no-store'); return void res.status(404).end(); }
  try {
    let value = await readReleaseSource(record.file, record.maxBytes);
    // A local server runs without a release: its own data/ stands in.
    if (value === null && process.env.NODE_ENV === 'development') {
      value = JSON.parse(await fs.readFile(path.join(process.cwd(), 'data', record.file), 'utf8'));
    }
    if (value === null) throw new Error(`The release has no ${record.file}`);
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
    res.json(value);
  } catch (error) {
    console.warn('[endfield]', error instanceof Error ? error.message : error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).end();
  }
}
