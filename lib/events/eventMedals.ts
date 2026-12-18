import type { Medal, MedalCatalogue, MedalSet } from '@/lib/account/medals';
import { eventTitle, isRerun } from './eventName.mjs';

export interface EventMedals {
  set: MedalSet | null;
  medals: Medal[];
  /** Present only for activities that have not reached the Global catalogue. */
  sourceLanguage?: 'zh-CN';
}

type MedalData = Pick<MedalCatalogue, 'medals' | 'sets'>;
export type EventMedalCatalogue = MedalCatalogue & { cnEvents?: MedalData };
type Activities = Record<string, { activity?: string | null }>;
const title = (name: string) => eventTitle(name).replace(/ Rerun$/i, '').toLowerCase();

/** Earlier rerun numbers do not identify the original activity (act5sre is act11d0).
 * The exact original title handles them, including differences in the leading tag. */
function originalActivity(name: string, activities: Activities): string | undefined {
  const activity = activities[name]?.activity;
  if (!isRerun(name)) return activity ?? undefined;
  const original = Object.keys(activities).find(key => !isRerun(key) && title(key) === title(name));
  // Later reruns sometimes drop a subtitle (Ideal City, So Long, Adele).
  return (original && activities[original].activity) || activity?.replace(/^act(\d+)sre$/, 'act$1side');
}

function fromRegion(name: string, key: string | undefined, catalogue: MedalData): EventMedals | null {
  // The client uses both 51side and Act2break. CC windows have no activity
  // ID in the schedule, but each season has one exact English set title.
  const season = /^Contingency Contract (.+)$/.exec(name)?.[1];
  const set = catalogue.sets.find(s => {
    if (season) return s.name === `Operation ${season} Engraved Medal Set` || s.name === `Battleplan ${season} Engraved Medal Set`;
    if (key) return s.id === `medalGroupActivity${key}` || s.id === `medalGroupActivityAct${key}`;
    return s.name === `${eventTitle(name)} Engraved Medal Set`;
  });
  if (!set && !key) return null;
  const members = new Set(set?.medals);
  // Crossover medals are hidden in the game. Match only an activity's own
  // side story or vignette IDs, never generic hidden story or tower records.
  const hidden = key && /^\d+(side|mini)$/.test(key) ? `medal_hidden_${key}_` : null;
  // Dolly's Playground is act1dp in activity_table but ac1dp in medal_table.
  const standalone = key === '1dp' ? 'ac1dp' : key;
  const medals = catalogue.medals.filter(m => {
    const base = m.origin ?? m.id;
    if (set) return members.has(base);
    return base.startsWith(`medal_activity_${standalone}_`) || base.startsWith(`medal_activity_act${standalone}_`)
      || (hidden !== null && base.startsWith(hidden));
  });
  if (!medals.length) return null;
  if (set && !set.medals.every(id => medals.some(m => m.id === id))) return null;
  return { set: set ?? null, medals };
}

export function selectEventMedals(name: string, activities: Activities, catalogue: EventMedalCatalogue): EventMedals | null {
  // This celebration shares a rewards source with Design of Strife (act42d0).
  if (name === 'Immemorial Bright') return null;
  const key = name === 'Pinch-Out Experimental Operation' ? '38d1' : originalActivity(name, activities)?.replace(/^act/, '');
  const global = fromRegion(name, key, catalogue);
  if (global || !catalogue.cnEvents) return global;
  const cn = fromRegion(name, key, catalogue.cnEvents);
  return cn ? { ...cn, sourceLanguage: 'zh-CN' } : null;
}
