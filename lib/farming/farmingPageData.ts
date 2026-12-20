import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import type { FarmingEvent, FarmingWindows, MaterialCountdown } from '@/lib/schedule/countdownWindows';
import { packRegionalPage, restoreRegionalPage } from '@/lib/time/regionalPage';
import type { FarmingSources } from './farmingSources';

export interface FarmingPageProps {
  /** The event windows. Readers resolve countdowns against the request clock. */
  windows?: FarmingWindows;
  /** Releases exported before windows carried fixed countdowns. */
  countdowns?: Record<string, MaterialCountdown>;
  eventStoreCountdown?: MaterialCountdown | null;
  now: number;
  sources?: FarmingSources;
}

type Drop = FarmingWindows['materials'][string][number];
type IndexedWindows = Omit<FarmingWindows, 'materials' | 'stageEvents'> & {
  stageEvents: FarmingEvent[];
  materials: Record<string, (Drop | number)[]>;
};
type FarmingWire = Omit<FarmingPageProps, 'windows'> & {
  __stageWindows: true;
  windows: IndexedWindows | PackedPage;
};

function stageWindows(events: FarmingEvent[]) {
  return events.flatMap(({ event, start, end, stages }) =>
    stages.map(({ stageCode }) => ({ event, start, end, stageCode })));
}

/** Reference only exact drop windows, including dates, stage, and any extra fields.
 * Preserve each material's own order and repeats. Store deadlines remain independent. */
function indexWindows(windows: FarmingWindows): IndexedWindows | undefined {
  const { stageEvents, materials } = windows;
  if (!Array.isArray(stageEvents) || !stageEvents.length || !materials ||
      !stageEvents.every(row => Array.isArray(row?.stages) && row.stages.every(stage => stage?.stageCode)) ||
      !Object.values(materials).every(list => Array.isArray(list) && list.every(row => typeof row !== 'number'))) return;

  const index = new Map(stageWindows(stageEvents).map((row, i) => [JSON.stringify(row), i]));
  return {
    ...windows, stageEvents,
    materials: Object.fromEntries(Object.entries(materials).map(([name, list]) =>
      [name, list.map(row => index.get(JSON.stringify(row)) ?? row)])),
  };
}

export function packFarmingPage(props: FarmingPageProps) {
  const page = packRegionalPage(props);
  const windows = props.windows && indexWindows(props.windows);
  if (!windows) return packPageProps(page, ['sources']);
  const wire: FarmingWire = { ...page, __stageWindows: true, windows: packPageProps(windows, ['stageEvents']) };
  return packPageProps(wire, ['sources']);
}

export function restoreFarmingPage(props: FarmingPageProps | FarmingWire): FarmingPageProps {
  const page = restoreRegionalPage(props);
  if (!('__stageWindows' in page)) return page;
  const { __stageWindows, ...rest } = page;
  const windows = unpackPageProps<IndexedWindows>(page.windows);
  const stages = stageWindows(windows.stageEvents);
  const materials = Object.fromEntries(Object.entries(windows.materials).map(([name, list]) =>
    [name, list.map(row => typeof row === 'number' ? { ...stages[row] } : row)]));
  return { ...rest, windows: { ...windows, materials } };
}
