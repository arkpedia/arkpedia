import { packPageProps, unpackPageProps } from '@/lib/content/pageRows';
import { packRegionalPage, restoreRegionalPage } from '@/lib/time/regionalPage';
import type { RegionalSchedules } from '@/lib/time/regional';
import type { GachaIconPools } from './gachaIconPools';
import type { GachaItem } from './gachaTypes';
import type { HeadhuntingBanner } from './headhuntingBanners';
import type { HowToObtainLookup } from './realGachaBanners';
import { packSimulatorWindows, restoreSimulatorWindows } from './simulatorWindows';

interface SimulatorFields {
  pools: GachaIconPools;
  banners: HeadhuntingBanner[];
  kernelLookup: Record<string, string>;
  releaseLookup: Record<string, string>;
  kernelExclusiveNames: string[];
  howToObtainLookup: HowToObtainLookup;
  __contentTables?: { 'regional-schedules'?: RegionalSchedules };
}

type Ref = string | number;
type Pools<T> = Record<keyof GachaIconPools, T[]>;

function mapPools<T, U>(pools: Pools<T>, transform: (row: T, tier: string) => U): Pools<U> {
  return Object.fromEntries(Object.entries(pools).map(([tier, rows]) =>
    [tier, rows.map(row => transform(row, tier))])) as Pools<U>;
}

function poolNames(pools: Pools<GachaItem>) {
  return Object.values(pools).flat().map(op => op.name);
}

const icon = (tier: string, name: string) => `/${tier}-star-icons/${name} - Base.webp`;
const image = (name: string) => `/headhunting-banner-images/${name.replaceAll('#', '')}.webp`;
const day = (d: string) => `20${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;

// A range ending in the same month needs only the second day. Leave
// irregular, estimated and older date strings exactly as the release wrote them.
function dateText<T extends string | null>(value: T | number): T | string {
  if (typeof value !== 'number') return value;
  const d = String(value);
  return d.length === 6 ? day(d) : day(d.slice(0, 6)) + '–' + day(d.length === 8 ? d.slice(0, 4) + d.slice(6) : d.slice(6));
}

function dateRef<T extends string | null>(value: T): T | number {
  if (!value) return value;
  const days = value.split('–').map(s => s.slice(2).replaceAll('/', ''));
  if (days.length === 2 && days[0].slice(0, 4) === days[1].slice(0, 4)) days[1] = days[1].slice(4);
  const digits = Number(days.join(''));
  return Number.isSafeInteger(digits) && digits >= 100000 && dateText(digits) === value ? digits : value;
}

function bannerName(ref: Ref) {
  if (typeof ref === 'string') return ref;
  if (ref >= 10000) return `Kernel Locating #${ref - 10000} (Global)`;
  return `${ref < 0 ? 'Kernel' : 'Standard Pool'} #${Math.abs(ref)} (Global)`;
}

function bannerRef(name: string) {
  const match = /^(Standard Pool|Kernel|Kernel Locating) #(\d+) \(Global\)$/.exec(name);
  if (!match) return name;
  const n = Number(match[2]);
  const ref = match[1] === 'Kernel' ? -n : match[1] === 'Kernel Locating' ? 10000 + n : n;
  return Number.isSafeInteger(ref) && bannerName(ref) === name ? ref : name;
}

const lineups = ['six_stars', 'five_stars', 'four_stars', 'rate_up_six_stars'] as const;
function canEncode(props: SimulatorFields) {
  return Array.isArray(props.banners) && props.banners.length >= 10 &&
    [props.pools, props.kernelLookup, props.releaseLookup, props.howToObtainLookup]
      .every(value => value && typeof value === 'object' && !Array.isArray(value)) &&
    Object.values(props.pools).every(rows => Array.isArray(rows) && rows.every(op => typeof op?.name === 'string')) &&
    [...Object.values(props.kernelLookup), ...Object.values(props.releaseLookup)].every(value => typeof value === 'string') &&
    Array.isArray(props.kernelExclusiveNames) && props.kernelExclusiveNames.every(name => typeof name === 'string') &&
    props.banners.every(banner => typeof banner?.name === 'string' &&
      (banner.banner_image === null || typeof banner.banner_image === 'string') &&
      [banner.cn_date, banner.global_date].every(date => date === null || typeof date === 'string') &&
      lineups.every(key => Array.isArray(banner[key]) && banner[key].every(name => typeof name === 'string')));
}

function encodeSimulator(props: SimulatorFields) {
  const pools = mapPools(props.pools, (row, tier) =>
    row.icon === icon(tier, row.name) && Object.keys(row).join(',') === 'name,icon' ? row.name : row);
  const names = poolNames(props.pools);
  const operators = new Map(names.map((name, i) => [name, i]));
  const op = (name: string) => operators.get(name) ?? name;
  const banners = props.banners.map(row => ({
    ...row, name: bannerRef(row.name), banner_image: row.banner_image === image(row.name) ? 0 as const : row.banner_image,
    global_date: dateRef(row.global_date), cn_date: dateRef(row.cn_date),
    six_stars: row.six_stars.map(op), rate_up_six_stars: row.rate_up_six_stars!.map(op),
    five_stars: row.five_stars.map(op), four_stars: row.four_stars!.map(op),
  }));
  const dates = (lookup: Record<string, string>) => ({
    keys: Object.keys(lookup).map(op), values: Object.values(lookup).map(v => v === 'N/A' ? 0 : dateRef(v)),
  });
  const table = props.__contentTables?.['regional-schedules'];
  return {
    ...props, pools, banners, __simulator: 1 as const,
    kernelExclusiveNames: props.kernelExclusiveNames.map(op),
    kernelLookup: dates(props.kernelLookup), releaseLookup: dates(props.releaseLookup),
    howToObtainLookup: packPageProps({
      keys: Object.keys(props.howToObtainLookup).map(op), rows: Object.values(props.howToObtainLookup),
    }, ['rows']),
    ...(table?.servers && { __contentTables: { ...props.__contentTables,
      'regional-schedules': packSimulatorWindows(table, new Map(props.banners.map((b, i) => [b.name, i])), op),
    } }),
  };
}

type SimulatorWire = ReturnType<typeof encodeSimulator>;

export function packSimulatorPage(props: SimulatorFields) {
  if (!canEncode(props)) return packPageProps(packRegionalPage(props), ['banners']);
  return packPageProps(encodeSimulator(props), ['banners']);
}

export function restoreSimulatorPage(props: SimulatorFields | SimulatorWire): SimulatorFields {
  if (!('__simulator' in props) || props.__simulator !== 1) return restoreRegionalPage(props as SimulatorFields);
  const { __simulator: _version, ...page } = props;
  const pools = mapPools(page.pools, (row, tier) =>
    typeof row === 'string' ? { name: row, icon: icon(tier, row) } : row);
  const names = poolNames(pools);
  const op = (value: Ref) => typeof value === 'number' ? names[value] : value;
  const banners = page.banners.map(row => {
    const name = bannerName(row.name);
    return {
      ...row, name, banner_image: row.banner_image === 0 ? image(name) : row.banner_image,
      global_date: dateText(row.global_date), cn_date: dateText(row.cn_date),
      six_stars: row.six_stars.map(op), rate_up_six_stars: row.rate_up_six_stars.map(op),
      five_stars: row.five_stars.map(op), four_stars: row.four_stars.map(op),
    };
  });
  const dates = ({ keys, values }: SimulatorWire['kernelLookup']) =>
    Object.fromEntries(keys.map((key, i) => [op(key), values[i] === 0 ? 'N/A' : dateText(values[i])]));
  const { keys, rows } = unpackPageProps(page.howToObtainLookup);
  const table = page.__contentTables?.['regional-schedules'];
  return {
    ...page, pools, banners, kernelExclusiveNames: page.kernelExclusiveNames.map(op),
    kernelLookup: dates(page.kernelLookup), releaseLookup: dates(page.releaseLookup),
    howToObtainLookup: Object.fromEntries(keys.map((key, i) => [op(key), rows[i]])),
    ...(table?.servers && { __contentTables: { ...page.__contentTables,
      'regional-schedules': restoreSimulatorWindows(table, banners.map(row => row.name), op),
    } }),
  };
}
