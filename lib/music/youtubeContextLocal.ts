import fs from 'node:fs';
import path from 'node:path';
import { getCanonicalSchedule } from '@/lib/schedule/canonicalServer';
import { getAllOperators } from '@/lib/operators/operators';
import { getAllSkins } from '@/lib/skins/skins';
import { getAllEvents } from '@/lib/schedule/schedule';
import { getSkinWindows } from '@/lib/skins/skinAvailability';
import confirmed from '@/data/skin-availability-windows.json';
import rotations from '@/data/skin-shop-rotations.json';
import type { RegionalSchedules } from '@/lib/time/regional';

/** Node-only source fallback for local builds and the daily content producer. */
export function localVideoContextRecords() {
  const skins = getAllSkins();
  const { events, banners } = getCanonicalSchedule();
  // Standalone content jobs read the hydrated files, without runtime JSON loaders.
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', file), 'utf8'));
  return {
    events,
    operators: getAllOperators(),
    skins,
    windows: getSkinWindows(skins, getAllEvents(), {
      confirmed,
      rotations,
      eventRewards: read('event-rewards.json'),
      eventStores: read('event-stores.json'),
    }),
    banners,
    // Hydration removes the derived community catalogue before this producer runs.
    stages: JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/stages-index.json'), 'utf8')) as { contentId?: string; code: string }[],
    regional: read('regional-schedules.json') as RegionalSchedules,
  };
}
