import { packPageProps, unpackPageProps } from '@/lib/content/pageRows';
import type { RegionalSchedule, RegionalSchedules, RegionalWindow } from '@/lib/time/regional';

type Ref = string | number;
type WindowRow = Omit<RegionalWindow, 'startAt' | 'endAt' | 'poolId'> & {
  startAt: Ref; endAt: Ref; poolId?: string | 0;
};
type Calendar = { keys: Ref[]; rows: WindowRow[] };

// The eight digits YYMMDDHH encode only an exact UTC hour. Never parse a
// timestamp in the browser's locale. Zero refers to the matching JP field.
function instant(value: Ref) {
  if (typeof value === 'string') return value;
  const d = String(value);
  return `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 6)}T${d.slice(6)}:00:00.000Z`;
}

function hour(value: string, shared?: string) {
  if (value === shared) return 0;
  if (!value.endsWith(':00:00.000Z')) return value;
  const digits = Number(value.slice(2, 4) + value.slice(5, 7) + value.slice(8, 10) + value.slice(11, 13));
  return Number.isInteger(digits) && digits >= 10000000 && instant(digits) === value ? digits : value;
}

const localPool = (globalId: string, server: string) => globalId.replace('_EN_', `_${server.toUpperCase()}_`);

function encodeCalendar(server: string, schedule: RegionalSchedule, table: RegionalSchedules, names: Map<string, number>) {
  const { banners } = schedule;
  if (!banners || Array.isArray(banners)) return;
  const keys = Object.keys(banners);
  const rows: WindowRow[] = [];
  for (const key of keys) {
    const row = banners[key];
    if (typeof row?.startAt !== 'string' || typeof row.endAt !== 'string' || typeof row.poolId === 'number') return;
    const shared = server === 'kr' ? table.servers.jp?.banners?.[key] : undefined;
    const globalId = server !== 'en' && table.servers.en?.banners?.[key]?.poolId;
    rows.push({
      ...row, startAt: hour(row.startAt, shared?.startAt), endAt: hour(row.endAt, shared?.endAt),
      ...(typeof globalId === 'string' && row.poolId === localPool(globalId, server) && { poolId: 0 }),
    });
  }
  return packPageProps<Calendar>({ keys: keys.map(key => names.get(key) ?? key), rows }, ['rows'], { indexText: ['localName'] });
}

export function packSimulatorWindows(table: RegionalSchedules, names: Map<string, number>) {
  // Keep the order of each region, including names that are absent from Global.
  const servers = Object.fromEntries(Object.entries(table.servers).map(([server, schedule]) => {
    const banners = schedule && encodeCalendar(server, schedule, table, names);
    return [server, banners ? { ...schedule, banners } : schedule];
  }));
  return { ...table, servers };
}

type WindowTable = ReturnType<typeof packSimulatorWindows>;

export function restoreSimulatorWindows(table: WindowTable, names: string[]): RegionalSchedules {
  function restore(server: string, global?: RegionalSchedule, japan?: RegionalSchedule): RegionalSchedule {
    const schedule = table.servers[server];
    const calendar = schedule?.banners;
    if (!calendar || !Array.isArray(calendar.keys)) return schedule as RegionalSchedule;
    const { keys, rows } = unpackPageProps<Calendar>(calendar as Calendar);
    const banners = Object.fromEntries(rows.map((row, i) => {
      const index = keys[i];
      const name = typeof index === 'number' ? names[index] : index;
      const shared = japan?.banners?.[name];
      const window = {
        ...row,
        startAt: row.startAt === 0 ? shared!.startAt : instant(row.startAt),
        endAt: row.endAt === 0 ? shared!.endAt : instant(row.endAt),
      };
      if (row.poolId === 0) window.poolId = localPool(global!.banners![name].poolId!, server);
      return [name, window as RegionalWindow];
    }));
    return { ...schedule, banners };
  }
  // Resolve dependencies first even when the release lists KR before JP.
  const en = restore('en');
  const jp = restore('jp', en);
  const servers = Object.fromEntries(Object.keys(table.servers).map(server =>
    [server, server === 'en' ? en : server === 'jp' ? jp : restore(server, en, jp)]));
  return { ...table, servers };
}
