import type { NextApiRequest, NextApiResponse } from 'next';
import { buildSimulator, type GachaRecord, type Item } from '@/endfield/lib/gacha';
import { readCalendar } from '@/endfield/lib/calendar';
import { loadRelease } from '@/lib/content/release';
import { contentUrl } from '@/lib/content/urls';
import { readEndfieldRecord } from '@/lib/edition/endfieldRecords';
import { publicRead } from '@/lib/edition/liveApi';

/**
 * What the Endfield gacha simulator pulls from (pages/endfield/gacha-simulator.tsx): the banners
 * open or announced, their line-ups and odds, and the names and pictures in them. Made here from
 * four records of the published data release, which together are a hundred times its size.
 */
interface Operators { operators: { id: string; name: string; rarity: number; image: string; details?: { profession: string; element: string } | null }[] }
interface Weapons { weapons: { id: string; name: string; rarity: number; image: string; type: string }[] }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  try {
    const [release, record, events, roster, reference] = await Promise.all([
      loadRelease(),
      readEndfieldRecord('endfield-gacha.json', 1_000_000) as Promise<GachaRecord>,
      readEndfieldRecord('endfield-events.json', 4_000_000),
      readEndfieldRecord('endfield-tier-list.json', 4_000_000) as Promise<Operators>,
      readEndfieldRecord('endfield-reference.json', 4_000_000) as Promise<Weapons>,
    ]);
    const calendar = readCalendar(events);
    if (!calendar) throw new Error('The calendar is unreadable');
    for (const version of calendar.versions) {
      for (const entry of version.entries) {
        if (entry.cover?.startsWith('/')) entry.cover = contentUrl(entry.cover, release?.context);
      }
    }
    // The pictures of the same release: a new operator's are there before the app is deployed again.
    const items = Object.fromEntries([
      // A new operator is listed by name before the game's tables give their class and element.
      ...roster.operators.map(({ id, name, rarity, image, details }) => ({ id, name, rarity, image, word: details?.profession ?? '', element: details?.element })),
      ...reference.weapons.map(({ id, name, rarity, image, type }) => ({ id, name, rarity, image, word: type })),
    ].map(item => [item.id, { ...item, image: contentUrl(item.image, release?.context) } as Item]));
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
    res.json(buildSimulator(record, calendar.versions, items, Date.now()));
  } catch (error) {
    console.warn('[endfield]', error instanceof Error ? error.message : error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).end();
  }
}
