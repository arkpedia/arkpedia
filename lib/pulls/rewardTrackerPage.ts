import { packOrderedRows, restoreOrderedRows } from '@/lib/content/orderedRows';
import { packPageProps } from '@/lib/content/pageRows';
import { packRegionalPage, restoreRegionalPage } from '@/lib/time/regionalPage';
import type { RegionalSchedules } from '@/lib/time/regional';
import { packBacklogPage, restoreBacklogPage, type BacklogPage } from './backlogPageRows';
import type { TrackerBacklog } from './backlogPageData';
import type { FreeReward } from './freeRewards';
import type { FirstClear } from './pulls';
import { packTrackerBacklog, restoreTrackerRows } from './rewardTrackerBacklog';
import { packSeries, restoreSeries } from './rewardTrackerSeries';
import { packTrackerWindows, restoreTrackerWindows } from './rewardTrackerWindows';

interface TrackerFields {
  backlogSources: TrackerBacklog;
  freeRewards?: FreeReward[];
  rewardIcons?: Record<string, string>;
  paradoxIcons?: Record<string, string>;
  __contentTables?: { 'regional-schedules'?: RegionalSchedules };
}

const stars = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
const roots = ['/material-icons/', ...stars.slice(1).map(word => `/${word}-star-icons/`), '/profile-avatars/'];
type Icon = string | 0 | [directory: number, file: string];

function iconPath(id: string, icon: Icon) {
  if (typeof icon === 'string') return icon;
  return icon === 0 ? `/material-icons/${id}.webp` : `${roots[icon[0]]}${icon[1]}.webp`;
}

function iconRef(id: string, path: string): Icon {
  if (path === iconPath(id, 0)) return 0;
  const root = roots.findIndex(prefix => path.startsWith(prefix));
  return root < 0 || !path.endsWith('.webp') ? path : [root, path.slice(roots[root].length, -5)];
}

function portrait(name: string, tier: number) {
  return `/${stars[tier]}-star-icons/${encodeURIComponent(name.split(' · ')[0] + ' - Base')}.webp`;
}

function packPortraits(rows: FirstClear[], icons: Record<string, string>) {
  const ids = Object.keys(icons);
  if (rows.length !== ids.length || !ids.every((id, i) => id === rows[i].operatorId)) return icons;
  return Object.values(icons).map((path, i) => {
    const tier = stars.indexOf(path.match(/^\/(\w+)-star-icons\//)?.[1] ?? '');
    const name = rows[i].name;
    return tier > 0 && name.isWellFormed() && path === portrait(name, tier) ? tier : path;
  });
}

function validStages(backlog: TrackerBacklog) {
  const strings = (list?: string[]) => list == null || (Array.isArray(list) && list.every(id => typeof id === 'string'));
  return backlog && Array.isArray(backlog.chapters) && Array.isArray(backlog.playable) &&
    [...backlog.chapters, ...backlog.playable].every(row => row && strings(row.stages) && strings(row.stageCodes)) &&
    Array.isArray(backlog.resources) && Array.isArray(backlog.annihilation) &&
    [...backlog.resources, ...backlog.annihilation].every(row => typeof row?.id === 'string') &&
    !Array.isArray(backlog.stageSanity) && Array.isArray(backlog.paradox) &&
    backlog.paradox.every(row => typeof row?.id === 'string' && typeof row.name === 'string' &&
      (row.operatorId == null || typeof row.operatorId === 'string'));
}

function packTrackerPage(props: TrackerFields) {
  const { backlogSources, freeRewards, rewardIcons, paradoxIcons } = props;
  const table = props.__contentTables?.['regional-schedules'];
  if (!table?.servers || '__zones' in table || Object.values(table.servers).some(schedule => !schedule ||
    typeof schedule !== 'object' || Array.isArray(schedule) || [schedule.releases, schedule.rewardWindows]
      .some(value => value != null && (typeof value !== 'object' || Array.isArray(value)))) ||
    !validStages(backlogSources) || !Array.isArray(freeRewards) || freeRewards.length < 10 ||
    !freeRewards.every(row => typeof row?.id === 'string' && typeof row.name === 'string') ||
    !rewardIcons || !paradoxIcons || typeof rewardIcons !== 'object' || typeof paradoxIcons !== 'object' ||
    Array.isArray(rewardIcons) || Array.isArray(paradoxIcons) ||
    [...Object.values(rewardIcons), ...Object.values(paradoxIcons)].some(path => typeof path !== 'string')) return;

  // Keep the columns in their original positions, with the sequences carrying
  // their values. This also preserves rows where optional fields differ.
  return {
    ...props, __tracker: 1 as const, backlogSources: packTrackerBacklog(backlogSources),
    freeRewards: {
      ids: packSeries(freeRewards.map(row => row.id)), names: packSeries(freeRewards.map(row => row.name)),
      rows: packOrderedRows(freeRewards.map(row => ({ ...row, id: '', name: '' }))),
    },
    rewardIcons: Object.fromEntries(Object.entries(rewardIcons).map(([id, path]) => [id, iconRef(id, path)])),
    paradoxIcons: packPortraits(backlogSources.paradox!, paradoxIcons),
    __contentTables: { ...props.__contentTables, 'regional-schedules': packTrackerWindows(table) },
  };
}

type TrackerWire = NonNullable<ReturnType<typeof packTrackerPage>>;

function restoreTrackerPage(wire: TrackerWire): TrackerFields {
  const { __tracker: _version, ...page } = wire;
  const backlogSources = restoreTrackerRows(page.backlogSources);
  const ids = restoreSeries(page.freeRewards.ids);
  const names = restoreSeries(page.freeRewards.names);
  const freeRewards = restoreOrderedRows(page.freeRewards.rows).map((row, i) => ({ ...row, id: ids[i], name: names[i] }));
  const paradoxIcons = Array.isArray(page.paradoxIcons) ? Object.fromEntries(page.paradoxIcons.map((path, i) => {
    const row = backlogSources.paradox![i];
    return [row.operatorId!, typeof path === 'number' ? portrait(row.name, path) : path];
  })) : page.paradoxIcons;
  return {
    ...page, backlogSources, freeRewards, paradoxIcons,
    rewardIcons: Object.fromEntries(Object.entries(page.rewardIcons).map(([id, ref]) => [id, iconPath(id, ref)])),
    __contentTables: { ...page.__contentTables, 'regional-schedules': restoreTrackerWindows(page.__contentTables['regional-schedules']) },
  };
}

export function packRewardPage(props: TrackerFields) {
  return packTrackerPage(props) ?? packPageProps(packBacklogPage(packRegionalPage(props)), ['freeRewards']);
}

export function restoreRewardPage<P extends BacklogPage>(props: P | TrackerWire) {
  if ('__tracker' in props) return props.__tracker === 1 ? restoreTrackerPage(props) : props;
  return restoreBacklogPage(restoreRegionalPage(props));
}
