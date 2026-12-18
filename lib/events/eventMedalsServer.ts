import { readShippedFile, readShippedTable } from '@/lib/content/shippedTable';
import { loadAllEventYears } from './loadEventsData';
import { selectEventMedals, type EventMedalCatalogue } from './eventMedals';

type Rewards = { events: Record<string, { activity?: string | null }> };

async function readIndex(rewards?: Rewards) {
  const catalogue = await readShippedFile<EventMedalCatalogue>('public/medal-catalogue.json', 'medal-catalogue.json');
  const source = rewards ?? await readShippedTable<Rewards>('event-rewards.json');
  const activities = Object.fromEntries(Object.entries(source.events).map(([name, entry]) => [name, { activity: entry.activity }]));
  for (const event of loadAllEventYears() as { name: string; activityId?: string }[]) {
    if (event.activityId) activities[event.name] = { activity: event.activityId };
  }
  return { catalogue, activities };
}

// Compile only this event's records into its page. Old releases without the
// slice use the deployed snapshot until the next content export.
let index: ReturnType<typeof readIndex> | undefined;
export async function eventMedals(name: string, rewards?: Rewards) {
  index ??= readIndex(rewards).catch(error => { index = undefined; throw error; });
  const { catalogue, activities } = await index;
  const data = selectEventMedals(name, activities, catalogue);
  // Opt-in, local review of unmirrored art. Never write local paths to an export.
  if (data && process.env.NODE_ENV === 'development' && process.env.ARKPEDIA_EXPORT_CONTENT !== '1'
    && process.env.ARKPEDIA_LOCAL_MEDAL_ART === '1') {
    const local = (path: string) => path.replace(/^\/profile-medals\//, '/.cache/profile-medals/');
    return {
      ...data,
      set: data.set?.background ? { ...data.set, background: local(data.set.background) } : data.set,
      medals: data.medals.map(m => m.icon ? { ...m, icon: local(m.icon) } : m),
    };
  }
  return data;
}
