import { packOrderedRows, restoreOrderedRows, type OrderedRows } from '@/lib/content/orderedRows';
import type { RegionalSchedule, RegionalSchedules, RegionalWindow } from '@/lib/time/regional';
import { packSeries, restoreSeries } from './rewardTrackerSeries';

function encodeSchedule(schedule: RegionalSchedule, zones: string[]) {
  const { rewardWindows, releases } = schedule;
  const keys = releases && Object.keys(releases);
  const sameOrder = keys && keys.length === zones.length && keys.every((key, i) => key === zones[i]);
  return {
    ...schedule,
    ...(rewardWindows && { rewardWindows: {
      ids: packSeries(Object.keys(rewardWindows)), rows: packOrderedRows(Object.values(rewardWindows)),
    } }),
    ...(releases && keys && { releases: {
      seconds: Object.values(releases), ...(!sameOrder && { keys: packSeries(keys) }),
    } }),
  };
}

type Schedule = ReturnType<typeof encodeSchedule>;

export function packTrackerWindows(table: RegionalSchedules) {
  // A JP or KR-only reward, local correction or different key order must
  // survive intact. Reuse a whole calendar only on an exact JSON match.
  const seen = new Map<string, string>();
  const zones = Object.keys(table.servers.en?.releases ?? {});
  const servers = Object.fromEntries(Object.entries(table.servers).map(([key, schedule]) => {
    const json = JSON.stringify(schedule);
    const previous = seen.get(json);
    seen.set(json, previous ?? key);
    return [key, previous ?? encodeSchedule(schedule, zones)];
  }));
  return { ...table, servers, __zones: packSeries(zones) };
}

export function restoreTrackerWindows(wire: ReturnType<typeof packTrackerWindows>): RegionalSchedules {
  const { __zones, ...table } = wire;
  const zones = restoreSeries(__zones);
  const servers = Object.fromEntries(Object.entries(wire.servers).map(([key, value]) => {
    const schedule = (typeof value === 'string' ? wire.servers[value] : value) as Schedule;
    const { releases, rewardWindows } = schedule;
    const result = { ...schedule } as RegionalSchedule;
    if (releases && Array.isArray(releases.seconds)) {
      const keys = Array.isArray(releases.keys) ? restoreSeries(releases.keys) : zones;
      result.releases = Object.fromEntries(releases.seconds.map((value, i) => [keys[i], value]));
    }
    if (rewardWindows && Array.isArray(rewardWindows.ids)) {
      const ids = restoreSeries(rewardWindows.ids);
      const rows = restoreOrderedRows(rewardWindows.rows as OrderedRows<RegionalWindow>);
      result.rewardWindows = Object.fromEntries(rows.map((row, i) => [ids[i], row]));
    }
    return [key, result];
  }));
  return { ...table, servers };
}
