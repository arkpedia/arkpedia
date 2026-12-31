import { TERRA_LANDMARKS } from './terraAtlas';

/** A story setting and the position of the Rhodes Island landship are
 * separate observations. Do not infer one from the other. Keep partial
 * dates as recorded. Screen coordinates belong to the illustrated map. */
interface EventRecord {
  date: string; approx?: boolean; sourceRef?: string; dating?: string;
  description: string; place: string; region: string;
  story: string; part: number; source: string;
  ship?: { place: string; region: string; source: string };
}

// Distinguish places within the same region. Approximate positions from
// https://arknights.wiki.gg/wiki/Map:Terra_World_Map revision 783520,
// reprojected to the illustrated relief. Use the region when only that
// level of detail is available. A mobile city may have moved since.
const cities: Record<string, { x: number; y: number }> = {
  Trimounts: TERRA_LANDMARKS['rhine-lab'],
  Caladon: { x: 544, y: 458 },
  'Caladon outskirts': { x: 544, y: 458 },
  Londinium: { x: 536, y: 437 },
  Wolumonde: { x: 638, y: 333 },
  Fels: { x: 638, y: 270 }, // Northern border of Leithanien, act29side_st01:15.
};
function coordinates(record: { region: string; place: string }) {
  const point = cities[record.place] ?? TERRA_LANDMARKS[record.region];
  return point && { x: point.x, y: point.y };
}

export function mapEvents(records: EventRecord[]) {
  return records.map(({ ship, dating, ...event }) => ({
    ...event, ...coordinates(event),
    // Older pinned reader packages called the date citation "dating".
    sourceRef: event.sourceRef ?? dating,
    ship: ship && coordinates(ship) ? { ...ship, ...coordinates(ship) } : undefined,
  }));
}
export type TerraStop = ReturnType<typeof mapEvents>[number];
