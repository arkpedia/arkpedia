import { localStageIndex, readStageIndex } from '@/lib/stages/stageIndex';
import contents from '@/data/stages-content.json';
import { getAllEvents } from '@/lib/schedule/schedule';
import { getContentPoster } from '@/lib/stages/stageContents';
import { publishedArt } from '@/lib/art/publishedArt';
import type { StageModeCard } from '@/lib/stages/stageTypes';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { getEventStoreWindows } from '@/lib/schedule/materialCountdown';
import { withLightRegionalTable } from '@/lib/time/regional';
import type { FarmingTier } from './farmingTypes';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import type { FarmingWindows } from '@/lib/schedule/countdownWindows';
import { farmingEvent, farmingSchedule } from './eventStageDrops';

export interface FarmingSource { name: string; art: string | null }
export type FarmingSources = Record<string, FarmingSource>;

/** Material drops, shop countdowns and stage lists can each name a different event. */
function farmingEventNames(windows?: FarmingWindows) {
  return new Set([
    ...(windows?.eventStore ?? []),
    ...(windows?.stageEvents ?? []),
    ...Object.values(windows?.materials ?? {}).flat(),
  ].flatMap(row => row.event ? [row.event] : []));
}

/** Resolve only the guide's sources on the server, including when it reads an older release. */
export function getFarmingSources(
  props: { windows?: FarmingWindows; __contentTables?: Record<string, unknown> },
  cards: Pick<StageModeCard, 'id' | 'name' | 'kind' | 'label' | 'art'>[] = [],
  releasedEvents: Pick<ScheduleEvent, 'name' | 'poster'>[] = [],
  stageIndex = localStageIndex(),
): FarmingSources {
  const result: FarmingSources = {};
  const tiers = (props.__contentTables?.['farming-tiers'] ?? []) as FarmingTier[];
  const stages = new Map(stageIndex.filter(stage => !stage.variant).map(stage => [stage.code, stage]));
  for (const tier of tiers) for (const material of tier.materials) for (const stage of material.stages) {
    const row = stages.get(stage.label);
    const content = row?.contentId ? contents[row.contentId as keyof typeof contents] : null;
    const chapter = stage.label.match(/^(?:S|H|R|JT|M)?(\d+)-/i)?.[1];
    const card = cards.find(card => card.id === row?.contentId)
      ?? (chapter ? cards.find(card => card.kind === 'story' && Number(card.label?.replace(/^EP\s*/, '')) === Number(chapter)) : undefined);
    if (card) result[stage.label] = { name: card.name, art: card.art };
    else if (content) result[stage.label] = { name: content.name, art: getContentPoster(content.id, content.kind, content.name) };
  }
  const names = farmingEventNames(props.windows);
  for (const event of getAllEvents()) {
    if (names.has(event.name)) result[event.name] = { name: event.name, art: publishedArt(event.poster) };
  }
  for (const event of releasedEvents) {
    // The published schedule has already checked its art against this release's
    // asset index. A bundled index must not reject an event added after deployment.
    if (names.has(event.name)) result[event.name] = { name: event.name, art: event.poster };
  }
  return result;
}

/** Use the same immutable release's chapter and event catalogues, including chapters newer than this app bundle. */
export async function finalizeFarmingSources<P extends { windows?: FarmingWindows; __contentRelease?: { release: string }; __contentTables?: Record<string, unknown> }>(props: P): Promise<P & { sources: FarmingSources }> {
  const release = props.__contentRelease?.release;
  const loaded = release ? await loadRelease() : undefined;
  const [stages, calendar, stageIndex] = await Promise.all([
    loaded && loaded.context.release === release ? readPageProps(loaded, '/stages') : null,
    farmingSchedule(release, loaded),
    props.__contentTables?.['farming-tiers'] ? readStageIndex() : [],
  ]);
  const stageEvents = (calendar?.events ?? []).flatMap(event => farmingEvent(event, calendar?.__contentTables?.event_materials ?? {}) ?? []);
  const stagesByName = new Map(stageEvents.map(event => [event.event, event]));
  const windows = props.windows;
  const stores = calendar ? getEventStoreWindows(calendar.events) : [];
  const knownStores = new Set(stores.map(shop => shop.event));
  const current = windows && calendar ? { ...props, windows: {
    stageEvents,
    eventStore: [...stores, ...windows.eventStore.filter(shop => !knownStores.has(shop.event))],
    materials: Object.fromEntries(Object.entries(windows.materials).map(([name, entries]) => [name, entries.map(row => {
      const match = row.event && stagesByName.get(row.event);
      return match ? { ...row, start: match.start, end: match.end } : row;
    })])),
  } } : props;
  const sources = getFarmingSources(current, (stages?.candidates ?? []) as StageModeCard[], calendar?.eventRows, stageIndex);
  return withLightRegionalTable({ ...current, sources }, { events: [...farmingEventNames(current.windows)] });
}
