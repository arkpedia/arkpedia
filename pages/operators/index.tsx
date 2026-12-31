import { withContentPage, withPageRows } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { filterValues, MODULE_FILTERS, moduleFilterValues, toggleFilter } from '@/lib/operators/rosterFilters';
import { sortClasses } from '@/lib/operators/classOrder';
import path from 'path';
import CatalogueLink from '@/components/ui/CatalogueLink';
import { useRouter } from 'next/router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { gridArrows } from '@/lib/ui/gridArrows';
import { useReaderClock } from '@/lib/time/readerClock';
import { DAY_MS, serverCalendarTime } from '@/lib/time/servers.mjs';
import { useSiteServer } from '@/lib/time/siteServer';
import { TemporaryCards } from '@/components/operators/TemporaryOperators';
import { searchTemporaryOperators, temporaryHref, temporaryRecruits, temporaryRosterRow, type TemporaryRosterRow } from '@/lib/operators/temporaryOperators';
import { shippedOperatorDirectory } from '@/lib/operators/operatorDirectory';
import { rosterMetadata } from '@/lib/operators/rosterMetadata';
import { getAllOperators, getTemporaryOperators } from '@/lib/operators/operators';
import { portraitStatus } from '@/lib/operators/operatorPortrait';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { getClassIconPath, getBranchIconPath } from '@/lib/operators/classBranchIcons';
import { isDebutAvailable, operatorRelease, operatorReleaseLabel } from '@/lib/operators/operatorAvailability';
import {
  LIMITED_SUBTYPES, OBTAIN_METHODS, WELFARE_SUBTYPES, obtainFilter, obtainMethodsOf, welfareMatches, welfareSourceOf,
} from '@/lib/operators/obtainMethods';
import { getLimitedBannerInfoLookup, getCelebrationBannerDates, type LimitedOperatorInfo } from '@/lib/gacha/limitedBannerType';
import { getAllHeadhuntingBanners } from '@/lib/gacha/headhuntingBannerData';
import { rosterReleaseForecasts } from '@/lib/operators/rosterReleaseForecast';
import { regionalLimitedNote, rosterForServer, type RegionalRosters } from '@/lib/operators/regionalRoster';
import { buildRegionalRosters, withRegionalRosters } from '@/lib/operators/regionalRosterServer';
import { limitedOperatorNote } from '@/lib/gacha/limitedRerunNotes';
import { operatorSearchMatcher } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import { operatorBelongsToFaction, expandFactionAliases } from '@/lib/operators/factionAliases';
import { publicFiles } from '@/lib/assets/publicAssets';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import PageHeader from '@/components/ui/PageHeader';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import OperatorCard from '@/components/operators/OperatorCard';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import InfoPopover from '@/components/ui/InfoPopover';
import DataLink from '@/components/account/DataLink';
import { ACCOUNT_TEXT } from '@/components/account/strings';
import { ownedFilter, useAccount } from '@/lib/account/accountStore';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import FilterSheet, { INLINE_RESET, type ActiveFilter } from '@/components/ui/FilterSheet';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useGridFlip } from '@/lib/ui/useGridFlip';
import { operatorHref } from '@/lib/operators/operatorHref';
import { useSiteLocale, useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { useLimitedNoteText } from '@/components/operators/useLimitedNoteText';
import {
  compareRosterValue, effectiveRosterStat, nextRosterBirthday, rosterBirthdayLabel, rosterCommunityValue, rosterReleaseDate,
  rosterStatBonuses, rosterStatValue, ROSTER_COMMUNITY_SORTS, ROSTER_GENDERS, ROSTER_PROFILE_SORTS, ROSTER_SORT_OPTIONS, ROSTER_STAT_SORTS, type BirthdayWords, type RosterOperator, type RosterSort,
} from '@/lib/operators/rosterSort';
import type { CommunityRosterRankings } from '@/lib/community/rankings';
import { useTimingQualifier } from '@/components/ui/useTimingQualifier';
import { useClassWord } from '@/components/operators/classStrings';

interface Props {
  operators: RosterOperator[];
  regionalRosters?: RegionalRosters;
  temporaryOperators?: TemporaryRosterRow[];
  releaseScheduleResolved?: boolean;
  /** The Limited operators' banner appearances and the Celebration dates, for the Obtain
   *  filter's Limited notes (days until a rerun), worked out at render from the clock. */
  limitedBannerInfo?: Record<string, LimitedOperatorInfo>;
  celebrationBannerDates?: string[];
  /** Each operator's tall portrait, by name (lib/operators/rosterPortraits.ts), added on the server. */
  portraits?: Record<string, string>;
  /** The build's clock, in unix milliseconds, rounded to the minute. */
  now: number;
}

type SortDir = 'asc' | 'desc';
function sortOption(value: string) {
  return ROSTER_SORT_OPTIONS.find(option => option.value === value) ?? ROSTER_SORT_OPTIONS[0];
}

function defaultSortDirection(field: string): SortDir {
  return ['birthday', 'dp', 'redeploy', 'interval'].includes(field) ? 'asc' : 'desc';
}

const NO_DATES: string[] = [];
const FILTER_DEFAULTS = {
  rarity: 'all', class: 'all', branch: 'all', faction: 'all', module: 'all', gender: 'all',
  obtain: '', 'obtain-type': 'all', temporary: '', owned: 'all', cn: '',
};
const ROSTER_DEFAULTS = { ...FILTER_DEFAULTS, q: '', sort: 'rarity', dir: '' };
const STAT_FORMAT = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

const COMING_SOON_WINDOW_DAYS = 10;

// For unknown dates and elapsed estimates, fall back to the roster's isFuture flag.
function daysUntilRelease(op: RosterOperator, clock: number): number | null {
  const release = operatorRelease(op);
  if (!release || (release.estimated && clock >= release.at)) return null;
  return (release.at - clock) / DAY_MS;
}

function isComingSoon(days: number | null): boolean {
  return days !== null && days > 0 && days <= COMING_SOON_WINDOW_DAYS;
}

/** When Global gets the operator: its own date, else the calendar's forecast (releaseForecast). */
function expectedRelease(op: RosterOperator): number | undefined {
  const at = operatorRelease(op)?.at ?? (op.releaseForecast ? Date.parse(op.releaseForecast) : NaN);
  return Number.isFinite(at) ? at : undefined;
}

/** Not on Global yet: a release date still ahead, or no usable date and the isFuture flag. */
function isUnreleased(op: RosterOperator, days: number | null): boolean {
  return days === null ? !!op.isFuture : days > 0;
}

type OperatorText = SiteText<typeof OPERATOR_TEXT.messages>;

/** Each welfare source's message, by the label obtainMethods.ts files it under. */
const WELFARE_KEYS: Record<string, keyof typeof OPERATOR_TEXT.messages> = {
  'Record Restore': 'welfare.record-restore', 'IS, RA, Main Story': 'welfare.modes-story', 'Credit Shop': 'welfare.credit-shop',
  'Purchase Certificates': 'welfare.purchase-certificates', 'Gold/Blue Certs': 'welfare.gold-blue-certs',
  'April Fools / Anniversary': 'welfare.april-fools-anniversary', 'Limited': 'welfare.limited',
};

function rosterStatText(operator: RosterOperator, stat: typeof ROSTER_STAT_SORTS[number], text: OperatorText): string {
  const label = text(`sort.${stat.value}`);
  const base = rosterStatValue(operator, stat.value);
  if (base === undefined) return `${label} —`;
  const unit = 'unit' in stat ? stat.unit.replace(' ', '\u00a0') : '';
  const bonuses = Object.entries(rosterStatBonuses(operator, stat.value) ?? {}).map(([source, amount]) =>
    `${amount > 0 ? '+' : '−'}${STAT_FORMAT.format(Math.abs(amount))}${unit}\u00a0${source === 'module' ? text('roster.statModule') : source === 'talent' ? text('roster.statTalent') : source}`);
  return `${label} ${STAT_FORMAT.format(base)}${unit}${bonuses.length ? ` (${bonuses.join(', ')})` : ''}`;
}

export default function OperatorsIndex(props: Props) {
  const { temporaryOperators = [], celebrationBannerDates = NO_DATES, portraits, now } = props;
  const siteServer = useSiteServer();
  const { operators, limitedBannerInfo } = useMemo(() => rosterForServer(props, siteServer), [props, siteServer]);
  /* A release exported before the Obtain filter carries no `obtain` on any operator: the filter
     is not drawn until one does (the nightly content run re-exports every page after a deploy). */
  const hasObtain = useMemo(() => operators.some((op) => op.obtain), [operators]);
  // Every filter and the sort live in the URL query, so a filtered view
  // survives reload and can be shared as a link. The saved-preferences
  // localStorage blob (loaded further down) only fills in keys the URL
  // doesn't carry -- an explicit query string always wins over whatever
  // this browser happened to have saved last time.
  const [query, update] = useQueryRecord(ROSTER_DEFAULTS, 'immediate');
  const {
    q: search, rarity: rarityFilter, class: classFilter, branch: branchFilter, faction: factionFilter,
    module: moduleFilter, gender: genderRaw, owned: ownedRaw, dir: sortDirRaw, sort: sortFieldRaw,
  } = query;
  const searchInput = useRef<HTMLInputElement>(null);
  const { aliases, loading: searchLoading } = useOperatorSearchCatalogue(!!search.trim());
  const searchRank = useMemo(() => operatorSearchMatcher(search, aliases), [search, aliases]);
  const moduleValues = useMemo(() => moduleFilterValues(filterValues(moduleFilter)), [moduleFilter]);
  const genderFilter = ROSTER_GENDERS.find(gender => gender === genderRaw) ?? 'all';
  // How the operator is obtained (lib/operators/obtainMethods), with the sub-type of the two
  // methods that have one: Limited's banner type, and Welfare's source. Not in the saved
  // preferences below: it is a question asked of the list, not a view the reader keeps.
  const temporaryPool = useMemo(() => temporaryRecruits(temporaryOperators, operators), [temporaryOperators, operators]);
  // Old links used a standalone toggle. The next edit writes only the Obtain selection.
  const obtainRaw = query.temporary === '1' ? 'temporary' : query.obtain;
  const obtainTypeRaw = query['obtain-type'];
  const rarityValues = useMemo(() => filterValues(rarityFilter), [rarityFilter]);
  const classValues = useMemo(() => filterValues(classFilter), [classFilter]);
  const branchValues = useMemo(() => filterValues(branchFilter), [branchFilter]);
  const factionValues = useMemo(() => filterValues(factionFilter), [factionFilter]);
  const obtainValues = useMemo(() => filterValues(obtainRaw).filter(value =>
    value === 'temporary' ? temporaryPool.length > 0 : hasObtain && obtainFilter(value)), [obtainRaw, temporaryPool, hasObtain]);
  const temporaryOnly = obtainValues.length === 1 && obtainValues[0] === 'temporary';
  const subtypeValues = useMemo(() => filterValues(obtainTypeRaw)
    .map(value => value.includes(':') ? value : LIMITED_SUBTYPES.some(type => type === value) ? `limited:${value}` : `welfare:${value}`)
    .filter(value => (obtainValues.includes('limited') && LIMITED_SUBTYPES.some(type => value === `limited:${type}`))
      || (obtainValues.includes('welfare') && WELFARE_SUBTYPES.some(source => value === `welfare:${source.label}`))), [obtainTypeRaw, obtainValues]);
  function changeObtain(values: string[]) {
    const subtypes = subtypeValues.filter(value => values.includes(value.split(':')[0]));
    update({ obtain: values.join(','), 'obtain-type': subtypes.join(',') || 'all', temporary: '' });
  }
  // Owned or not, by the imported account (lib/account/accountStore); ignored without one.
  const owned = ownedFilter(ownedRaw);
  const account = useAccount();
  const ownedNames = useMemo(() => new Set(account?.operators ?? []), [account]);
  // Normalize saved and shared sort values against the available options.
  const selectedSort = sortOption(sortFieldRaw);
  const sortField: RosterSort = selectedSort.value;
  const defaultSortDir = defaultSortDirection(sortField);
  const sortDir: SortDir = sortDirRaw === 'asc' || sortDirRaw === 'desc' ? sortDirRaw : defaultSortDir;
  const statSort = ROSTER_STAT_SORTS.find(option => option.value === sortField);
  const profileSort = ROSTER_PROFILE_SORTS.find(option => option.value === sortField)?.value;
  const communitySort = ROSTER_COMMUNITY_SORTS.find(option => option.value === sortField)?.value;
  const useCommunitySort = !temporaryOnly && communitySort !== undefined;
  const [rankings, setRankings] = useState<CommunityRosterRankings | null>(null);
  const [rankingsError, setRankingsError] = useState(false);
  const [rankingsRetry, setRankingsRetry] = useState(0);
  useEffect(() => {
    if (!useCommunitySort || rankings) return;
    const controller = new AbortController();
    void fetch('/api/community/rankings?server=all&view=roster', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Community rankings unavailable');
        return await response.json() as CommunityRosterRankings;
      }).then(result => { if (!controller.signal.aborted) { setRankings(result); setRankingsError(false); } })
      .catch(() => { if (!controller.signal.aborted) setRankingsError(true); });
    return () => controller.abort();
  }, [rankings, rankingsRetry, useCommunitySort]);
  const rankingsByName = useMemo(() => new Map(rankings?.roster?.map(row => [row.operator, row])), [rankings]);
  // Show CN (?cn=1) adds unreleased operators to the usual roster and search results.
  const showUnreleased = query.cn === '1';
  // Whole rows at eight, six, four and three to a row.
  const PAGE_SIZE = 48;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // "Days until release" is judged against the READER's clock, not the
  // build's. A static build can be weeks old, and a roster that still
  // tags a long-released operator "In 3 days" is actively wrong -- so
  // the markup and first client paint render from the build's clock
  // (they must agree, or React flags a hydration mismatch) and an
  // effect re-picks the real time immediately on mount (useReaderClock,
  // lib/time/readerClock.ts). Same pattern as the Terminal page's clock.
  // Rounded to the minute, so a re-read within it is a no-op for React.
  const clock = useReaderClock(now, { tickMs: 1000 });
  // The game's own names in the reader's language, printed on the cards only: search, sort,
  // filters and links keep the English name.
  const official = useOfficialRecordNames();
  const text = useSiteText(OPERATOR_TEXT);
  const qualifier = useTimingQualifier();
  const accountText = useSiteText(ACCOUNT_TEXT);
  const obtainOptions = [
    ...(hasObtain ? OBTAIN_METHODS.map(method => ({ value: method.key, label: text(`obtain.${method.key}`) })) : []),
    ...(temporaryPool.length ? [{ value: 'temporary', label: text('temporary.filter') }] : []),
  ];
  const classWord = useClassWord();
  const limitedNoteText = useLimitedNoteText();
  const locale = useSiteLocale();
  const birthdayWords: BirthdayWords = {
    unknown: () => text('roster.birthdayUnknown'),
    today: date => text('roster.birthdayToday', { date }),
    inDays: (date, count) => text('roster.birthdayIn', { date, count }),
  };
  const birthdayToday = sortField === 'birthday'
    ? Math.floor(+serverCalendarTime(new Date(clock), siteServer) / DAY_MS) * DAY_MS
    : undefined;
  const sortValue = useMemo(() => {
    if (birthdayToday !== undefined) {
      const birthdays = new Map(operators.map(op => [op.name, nextRosterBirthday(op.bio?.birthday, birthdayToday)]));
      return (op: RosterOperator) => birthdays.get(op.name);
    }
    if (statSort) return (op: RosterOperator) => effectiveRosterStat(op, statSort.value);
    if (profileSort) return (op: RosterOperator) => op.bio?.[profileSort]?.value;
    if (communitySort && rankings?.roster) return (op: RosterOperator) =>
      rosterCommunityValue(communitySort, op, rankingsByName.get(op.name), rankings.contributors);
    return null;
  }, [birthdayToday, operators, statSort, profileSort, communitySort, rankings, rankingsByName]);

  const rarities = useMemo(
    () => Array.from(new Set(operators.map((op) => op.rarity).filter((r): r is number => r != null))).sort(
      (a, b) => b - a
    ),
    [operators]
  );
  const classes = useMemo(
    () => sortClasses(operators.map((op) => op.class).filter((c): c is string => !!c)),
    [operators]
  );
  // Branch options narrow to whichever class is currently selected, so the
  // list doesn't show irrelevant branches once a class filter is active.
  const branches = useMemo(() => {
    const pool = classValues.length === 0 ? operators : operators.filter((op) => classValues.includes(op.class ?? '') || branchValues.includes(op.branch ?? ''));
    return Array.from(new Set(pool.map((op) => op.branch).filter((b): b is string => !!b))).sort();
  }, [operators, classValues, branchValues]);
  const factions = useMemo(
    () =>
      Array.from(
        new Set(
          operators
            .flatMap((op) => [op.faction, ...(op.umbrellaFactions || []), ...(op.connectedFactions || [])])
            .filter((f): f is string => !!f)
        )
      ).sort(),
    [operators]
  );

  // When a faction filter is active, ranks which tier an operator
  // matched on -- main first, then umbrella, then connected -- so the
  // "most directly" affiliated operators surface first rather than the
  // three tiers being mixed together in whatever order they'd
  // otherwise sort in.
  function factionMatchRank(op: RosterOperator, filterFaction: string): number {
    const equivalents = filterValues(filterFaction).flatMap(expandFactionAliases);
    if (op.faction && equivalents.includes(op.faction)) return 0;
    if ((op.umbrellaFactions || []).some((f) => equivalents.includes(f))) return 1;
    if ((op.connectedFactions || []).some((f) => equivalents.includes(f))) return 2;
    return 3; // shouldn't happen post-filter, but a safe fallback either way
  }

  // Collectible operators under every filter except account ownership.
  const matching = useMemo(() => {
    let list = operators;
    if (!showUnreleased) {
      list = list.filter((op) => {
        const days = daysUntilRelease(op, clock);
        if (days === null) return !op.isFuture; // no known date -- fall back to the existing flag
        return days <= COMING_SOON_WINDOW_DAYS; // already released, or releasing within the window
      });
    }
    if (rarityValues.length) list = list.filter((op) => rarityValues.includes(String(op.rarity)));
    if (classValues.length) list = list.filter((op) => classValues.includes(op.class ?? ''));
    if (branchValues.length) list = list.filter((op) => branchValues.includes(op.branch ?? ''));
    if (factionValues.length) list = list.filter(op => factionValues.some(faction => operatorBelongsToFaction(op, faction)));
    if (moduleValues.length) list = list.filter(op => {
      const modules = showUnreleased ? op : op.globalModules;
      return moduleValues.some(value => value === 'any' ? modules?.hasUpgradeModule : modules?.moduleTypes?.includes(value));
    });
    if (genderFilter !== 'all') list = list.filter(op => (op.bio?.gender ?? 'Unknown') === genderFilter);
    if (obtainValues.length) list = list.filter(op => obtainValues.some(method => {
      const key = obtainFilter(method);
      if (!key || !op.obtain?.methods.includes(key)) return false;
      const selected = subtypeValues.filter(value => value.startsWith(`${method}:`)).map(value => value.slice(method.length + 1));
      if (!selected.length) return true;
      if (method === 'limited') return selected.includes(limitedBannerInfo[op.name]?.type ?? '');
      if (method === 'welfare') return selected.some(type => welfareMatches(op.obtain?.welfare, type));
      return true;
    }));
    if (search.trim()) {
      list = list.filter((op) => Number.isFinite(searchRank(op)));
    }
    return list;
  }, [operators, showUnreleased, rarityValues, classValues, branchValues, factionValues, moduleValues, genderFilter, obtainValues, subtypeValues, limitedBannerInfo, search, searchRank, clock]);

  const filtered = useMemo(() => {
    const list = account && owned !== 'all' ? matching.filter((op) => ownedNames.has(op.name) === (owned === 'owned')) : matching;
    return [...list].sort((a, b) => {
      if (search.trim()) {
        const relDiff = searchRank(a) - searchRank(b);
        if (relDiff !== 0) return relDiff;
      }
      // Show CN puts the operators Global does not have yet in front, so pressing it shows
      // what it added: latest release first (the forecast where no date is on record), the
      // Global roster after them in the chosen order.
      if (showUnreleased) {
        const aCn = isUnreleased(a, daysUntilRelease(a, clock));
        const bCn = isUnreleased(b, daysUntilRelease(b, clock));
        if (aCn !== bCn) return aCn ? -1 : 1;
        if (aCn) {
          const da = expectedRelease(a);
          const db = expectedRelease(b);
          // Furthest from Global first, ending with the next to arrive, so the CN block
          // meets the Global roster at today. No date or forecast at all counts as furthest.
          if (da !== db) {
            if (da === undefined) return -1;
            if (db === undefined) return 1;
            return db - da;
          }
          const ra = a.rarity ?? -1;
          const rb = b.rarity ?? -1;
          if (ra !== rb) return rb - ra;
          return a.name.localeCompare(b.name);
        }
      }
      if (sortValue) {
        const difference = compareRosterValue(sortValue(a), sortValue(b), sortDir === 'asc');
        if (difference) return difference;
        if (sortField === 'block') {
          const baseDifference = compareRosterValue(rosterStatValue(a, 'block'), rosterStatValue(b, 'block'), false);
          if (baseDifference) return baseDifference;
        }
        return a.name.localeCompare(b.name);
      }
      // A faction filter is active -- rank by which tier matched
      // (main, then umbrella, then connected) ahead of the normal
      // sort field, same reasoning as the search-relevance check
      // above: a deliberate filter choice takes priority over the
      // default ordering.
      if (factionFilter !== 'all') {
        const rankDiff = factionMatchRank(a, factionFilter) - factionMatchRank(b, factionFilter);
        if (rankDiff !== 0) return rankDiff;
      }
      if (sortField === 'releaseDate') {
        const da = operatorRelease(a)?.at;
        const db = operatorRelease(b)?.at;
        if (da === undefined && db === undefined) return a.name.localeCompare(b.name);
        if (da === undefined) return 1; // missing dates always sort last, regardless of direction
        if (db === undefined) return -1;
        const diff = da - db;
        if (diff !== 0) return sortDir === 'desc' ? -diff : diff;
        return a.name.localeCompare(b.name);
      }
      const ra = a.rarity ?? -1;
      const rb = b.rarity ?? -1;
      if (ra !== rb) return sortDir === 'desc' ? rb - ra : ra - rb;
      return a.name.localeCompare(b.name);
    });
  }, [matching, showUnreleased, factionFilter, searchRank, search, sortDir, sortField, sortValue, clock, account, owned, ownedNames]);
  /* A filter chip's press paints before the roster is refiltered: the chips read the filters,
     the grid this deferred copy (360 ms per press in the field, 2026-10-27). */
  const deferred = useDeferredValue(filtered);
  const shown = temporaryOnly ? [] : deferred;
  // Temporary records are reference-only. Never feed them into owned counts,
  // imported builds or the community rankings, even when names coincide.
  const recruits = useMemo(() => {
    if (obtainValues.length ? !obtainValues.includes('temporary') : !search.trim()) return [];
    if (moduleValues.length || genderFilter !== 'all' || (account && owned !== 'all')) return [];
    const pool = temporaryPool.filter(op =>
      (!rarityValues.length || rarityValues.includes(String(op.rarity)))
      && (!classValues.length || classValues.includes(op.profession))
      && (!branchValues.length || branchValues.includes(op.branch))
      && (!factionValues.length || (op.group === 'elite' && factionValues.some(f => f === 'Elite Op' || f === 'Rhodes Island'))));
    const stat = statSort?.value;
    const value = (op: TemporaryRosterRow) => stat ? op.max[stat] : op.rarity;
    pool.sort((a, b) => (value(a) - value(b)) * (sortDir === 'asc' ? 1 : -1) || a.name.localeCompare(b.name));
    return searchTemporaryOperators(pool, search);
  }, [temporaryPool, search, rarityValues, classValues, branchValues, factionValues, moduleValues, genderFilter, obtainValues, account, owned, statSort, sortDir]);
  const total = filtered.length + recruits.length;
  const nextOwned = owned === 'all' ? 'owned' : owned === 'owned' ? 'missing' : 'all';
  const nextOwnership = text('roster.nextOwnership', { next: accountText(`owned.${nextOwned}`) });
  /* A chip filter the reader presses slides the cards that stay on screen to their new places
     (lib/ui/useGridFlip). Not the search, which reorders on every key, nor the sort, which
     reshuffles the whole roster so almost nothing stays on screen. Deferred with the list,
     so it changes in the render that draws the new grid. */
  const rosterGrid = useRef<HTMLDivElement>(null);
  useGridFlip(rosterGrid, useDeferredValue(JSON.stringify([rarityFilter, classFilter, branchFilter, factionFilter, moduleFilter, genderFilter, obtainRaw, obtainTypeRaw, showUnreleased, ownedRaw])));

  // The phone's Filters sheet (components/ui/FilterSheet): one chip per filter that is on,
  // and a hold over the list so a filter pressed in the sheet cannot clamp the reader.
  const hold = useSwitchHold('operators');
  const activeFilters: ActiveFilter[] = [
    ...rarityValues.map(value => ({ key: `rarity:${value}`, label: `${value}★`, remove: () => update({ rarity: toggleFilter(rarityFilter, value) }) })),
    ...classValues.map(value => ({ key: `class:${value}`, label: classWord(value), remove: () => update({ class: toggleFilter(classFilter, value) }) })),
    ...branchValues.map(value => ({ key: `branch:${value}`, label: value, remove: () => update({ branch: toggleFilter(branchFilter, value) }) })),
    ...factionValues.map(value => ({ key: `faction:${value}`, label: official.factionName(value), remove: () => update({ faction: toggleFilter(factionFilter, value) }) })),
    ...moduleValues.map(value => ({ key: `module:${value}`, label: text(`roster.module.${value}`), remove: () => update({ module: moduleValues.filter(type => type !== value).join(',') || 'all' }) })),
    ...(genderFilter !== 'all' ? [{ key: 'gender', label: genderFilter, remove: () => update({ gender: 'all' }) }] : []),
    ...obtainValues.map(value => ({ key: `obtain:${value}`, label: obtainOptions.find(option => option.value === value)?.label ?? value, remove: () => changeObtain(obtainValues.filter(method => method !== value)) })),
    ...subtypeValues.map(value => ({ key: `subtype:${value}`, label: value.slice(value.indexOf(':') + 1), remove: () => update({ 'obtain-type': subtypeValues.filter(type => type !== value).join(',') || 'all' }) })),
    ...(showUnreleased ? [{ key: 'cn', label: text('roster.showCn'), remove: () => update({ cn: '' }) }] : []),
    ...(account && owned !== 'all' ? [{ key: 'owned', label: accountText(owned === 'owned' ? 'owned.owned' : 'owned.missing'), remove: () => update({ owned: 'all' }) }] : []),
  ];
  /** The sheet's Reset: every filter a chip shows (the search keeps its own ×). */
  function resetSheet() {
    update(FILTER_DEFAULTS);
  }

  function resetFilters() {
    update({ ...FILTER_DEFAULTS, q: '' });
  }

  // Loads saved filter/sort preferences once the router is ready --
  // deliberately does NOT include the free-text search box, since that
  // feels like a transient lookup action rather than a persistent view
  // preference; a stale old search term silently still filtering the
  // roster next visit would be more surprising than helpful. (Search
  // still round-trips through the URL as ?q=, which IS the shareable,
  // deliberate form of it.)
  //
  // Waiting for router.isReady (instead of plain mount) matters: only
  // then is the query string actually populated, and a saved preference
  // must NEVER override a key the URL explicitly carries -- someone
  // following a shared "?class=Sniper" link should see Snipers, not
  // whatever this browser filtered by last month. Keys the URL is
  // silent on fall back to the saved blob, and applying them through
  // the query update means the restored view also lands in
  // the address bar, ready to share.
  const router = useRouter();
  // Preserve links to the former quick-view dialog.
  const recruit = temporaryOperators.find(op => op.id === router.query.recruit);
  useEffect(() => {
    if (recruit) void router.replace(temporaryHref(recruit));
  }, [recruit, router]);
  const savedPrefsAppliedRef = useRef(false);
  useEffect(() => {
    if (!router.isReady || savedPrefsAppliedRef.current) return;
    // A client navigation can mount this page before routeChangeComplete.
    // useQueryRecord consumes that landing event; restore saved choices after
    // it, so the bare roster link cannot overwrite them with its defaults.
    const timer = window.setTimeout(() => {
      savedPrefsAppliedRef.current = true;
      try {
        const saved = localStorage.getItem('operatorsFilters');
        if (!saved) return;
        const parsed = JSON.parse(saved);
        const inUrl = (key: string) => typeof router.query[key] === 'string' && router.query[key] !== '';
        const preferences: Partial<typeof ROSTER_DEFAULTS> = {};
        for (const key of ['rarity', 'class', 'branch', 'faction', 'module', 'gender'] as const) {
          const value = parsed[`${key}Filter`];
          if (!inUrl(key) && typeof value === 'string' && value) preferences[key] = value;
        }
        if (!inUrl('dir') && !inUrl('sort') && parsed.sortDir) preferences.dir = parsed.sortDir;
        if (!inUrl('sort') && parsed.sortField) preferences.sort = parsed.sortField;
        if (!inUrl('cn') && typeof parsed.showUnreleased === 'boolean') preferences.cn = parsed.showUnreleased ? '1' : '';
        if (Object.keys(preferences).length) update(preferences);
      } catch {
        // Corrupted or unavailable -- just fall back to defaults.
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // The update function is stable; router.query is read
    // fresh on the run that matters (the one where isReady flips).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  const isFirstFilterEffectRunRef = useRef(true);
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    // Skip saving on this effect's own first run (mount). On that pass
    // the closure holds the ORIGINAL default filter values -- the URL's
    // query and the saved-preferences blob only get applied later, once
    // router.isReady flips -- so saving here would silently overwrite
    // the stored preferences back to defaults before the user ever saw
    // them take effect. Only from the SECOND run onward (a later commit
    // where the applied state has already propagated) does this reflect
    // real values worth saving. Note that this means a followed share
    // link's filters also get saved as the new preference -- the view
    // on screen is the view that persists, whichever way it arrived.
    if (isFirstFilterEffectRunRef.current) {
      isFirstFilterEffectRunRef.current = false;
      return;
    }
    try {
      localStorage.setItem(
        'operatorsFilters',
        JSON.stringify({ rarityFilter, classFilter, branchFilter, factionFilter, moduleFilter, genderFilter, sortDir: sortDirRaw, sortField, showUnreleased })
      );
    } catch {
      // Not persisted this session -- not worth failing over.
    }
  }, [search, rarityFilter, classFilter, branchFilter, factionFilter, moduleFilter, genderFilter, sortDirRaw, sortField, showUnreleased]);

  return (
    <>
      <PageMeta title={text('roster.metaTitle')} description={text('roster.metaDescription')} path="/operators" />

      <PageHeader stickyActions eyebrow={text('roster.eyebrow')} title={text('roster.title')}

        actions={<div className="roster-controls operator-roster-controls">
          <SearchInput inputRef={searchInput} className="roster-search" label={text('roster.search')} name="operator-search" placeholder={text('roster.searchPlaceholder')} value={search} onChange={q => update({ q })} />

          {/* On a phone everything but the search folds into the Filters sheet. */}
          <FilterSheet controlsClassName="roster-controls operator-roster-sheet" active={activeFilters} onReset={resetSheet} hold={hold} controls={<>
          {/* Independent filter chips: pressing the lit one clears it. */}
          <div className="roster-rarity-class-row">
            <div className="roster-button-group" role="group" aria-label={text('roster.rarity')}>
              {rarities.map((r) => (
                <button
                  type="button"
                  key={r}
                  className="filter-chip"
                  aria-label={text('roster.stars', { count: r })}
                  aria-pressed={rarityValues.includes(String(r))}
                  onClick={() => update({ rarity: toggleFilter(rarityFilter, String(r)) })}
                >
                  {r}★
                </button>
              ))}
            </div>

            <div className="roster-button-group roster-class-toggles" role="group" aria-label={text('roster.class')}>
              {classes.map((c) => {
                const iconPath = getClassIconPath(c);
                return (
                  <button
                    type="button"
                    key={c}
                    className="filter-chip roster-icon-chip"
                    aria-label={classWord(c)}
                    aria-pressed={classValues.includes(c)}
                    onClick={() => update({ class: toggleFilter(classFilter, c) })}
                  >
                    {iconPath && <OperatorGameIcon src={iconPath} label={classWord(c)} size={24} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="roster-filter-row">
          <StyledSelect multiple className="roster-branch" label={text('roster.subclass')} value={branchValues}
            onChange={values => update({ branch: values.join(',') || 'all' })} placeholder={text('roster.allSubclasses')}
            options={branches.map(branch => ({ value: branch, label: official.branchName(branch), group: operators.find(op => op.branch === branch)?.class ?? '' }))
              .sort((a, b) => classes.indexOf(a.group) - classes.indexOf(b.group) || a.label.localeCompare(b.label))}
            renderOption={option => <>{getBranchIconPath(option.value) && <span aria-hidden="true"><OperatorGameIcon src={getBranchIconPath(option.value)!} label={option.label} size={20} /></span>}<span>{option.label}</span></>} />

          <StyledSelect multiple className="roster-faction" label={text('roster.faction')} value={factionValues}
            onChange={values => update({ faction: values.join(',') || 'all' })} placeholder={text('roster.allFactions')}
            options={factions.map(f => ({ value: f, label: official.factionName(f), lang: official.faction(f) ? official.lang : 'en' }))}
            renderOption={option => <span lang={option.lang}>{option.label}</span>} />
          <StyledSelect label={text('roster.gender')} value={genderFilter} onChange={gender => update({ gender })}
            options={[{ value: 'all', label: text('roster.allGenders') }, ...ROSTER_GENDERS.map(value => ({ value, label: text(`gender.${value}`) }))]} />
          <StyledSelect multiple className="roster-module" label={text('roster.module')} placeholder={text('section.modules')} value={moduleValues}
            onChange={values => update({ module: moduleFilterValues(values).join(',') || 'all' })}
            options={MODULE_FILTERS.map(value => ({ value, label: text(`roster.module.${value}`) }))} />
          {obtainOptions.length > 0 && <StyledSelect multiple className="roster-obtain" label={text('roster.obtain')} value={obtainValues}
            onChange={changeObtain} placeholder={text('roster.anyObtain')}
            options={obtainOptions} />}
          {hasObtain && obtainValues.some(value => value === 'limited' || value === 'welfare') && (
            <StyledSelect multiple className="roster-obtain" label={text('roster.subtype')} value={subtypeValues}
              onChange={values => update({ 'obtain-type': values.join(',') || 'all' })} placeholder={text('roster.anySubtype')}
              options={[
                ...(obtainValues.includes('limited') ? LIMITED_SUBTYPES.map(type => ({ value: `limited:${type}`, label: text(`limited.${type}`), group: text('roster.limitedType') })) : []),
                ...(obtainValues.includes('welfare') ? WELFARE_SUBTYPES.map(source => ({ value: `welfare:${source.label}`, label: WELFARE_KEYS[source.label] ? text(WELFARE_KEYS[source.label]) : source.label, group: text('roster.welfareSource') })) : []),
              ]} />
          )}

          <button
            type="button"
            className="filter-chip"
            aria-pressed={showUnreleased}
            onClick={() => update({ cn: showUnreleased ? '' : '1' })}
          >
            {text('roster.showCn')}
          </button>

          <div className="roster-account" role="group" aria-label={text('roster.owned')}>
            {account ? (
              <button type="button" className={`filter-chip roster-ownership${owned === 'all' ? '' : ' active'}`}
                title={nextOwnership} aria-label={`${accountText(`owned.${owned}`)} ${total}. ${nextOwnership}`}
                onClick={() => update({ owned: nextOwned })}>
                {accountText(`owned.${owned}`)} <span className="filter-chip-count">{total}</span>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6" />
                </svg>
              </button>
            ) : <>
              <DataLink />
              <span className="roster-count hint" role="status">{accountText('owned.all')} <span className="filter-chip-count">{total}</span></span>
            </>}
          </div>
          </div>

          <div className="roster-sort-row" role="group" aria-label={text('roster.sortGroup')}>
            <StyledSelect className="roster-sort-picker" label={text('roster.sortBy')} value={temporaryOnly && !statSort ? 'rarity' : sortField}
              options={ROSTER_SORT_OPTIONS.filter(option => !temporaryOnly || option.value === 'rarity' || ('group' in option && option.group === 'Stats')).map(option => ({ ...option, label: text(`sort.${option.value}`), ...('group' in option ? { group: text(`sort.group.${option.group as 'Stats' | 'Profile' | 'Community'}`) } : {}) }))} menuMaxHeight={720} onChange={value => {
              update({ sort: value, dir: value === 'birthday' || defaultSortDirection(value) !== defaultSortDir ? '' : sortDirRaw });
            }} />
            <button
              type="button"
              className="ghost roster-sort-direction"
              data-dir={sortDir}
              onClick={() => update({ dir: sortDir === 'desc' ? 'asc' : 'desc' })}
              aria-label={sortDir === 'desc' ? text('roster.sortDesc') : text('roster.sortAsc')}
              title={sortDir === 'desc' ? text('roster.sortDesc') : text('roster.sortAsc')}
            >
              <span aria-hidden="true">↓</span>
            </button>
            <button type="button" className={`ghost ${INLINE_RESET}`} disabled={!search && activeFilters.length === 0} onClick={resetFilters}>
              {text('roster.reset')}
            </button>
            <span className="roster-sort-help">
              {statSort && <InfoPopover label={text('roster.statsHelp')}>
                {statSort.value === 'block'
                  ? <p>{text('roster.statsHelp.block')}</p>
                  : statSort.value === 'redeploy'
                    ? <p>{text('roster.statsHelp.redeploy')}</p>
                    : <p>{text('roster.statsHelp.base')}</p>}
              </InfoPopover>}
              {useCommunitySort && <InfoPopover label={text('roster.communityHelp')}>
                <p>{text('roster.communityHelp.owned')}</p>
                <p>{text('roster.communityHelp.built')}</p>
                <p>{text('roster.communityHelp.mastery')}</p>
              </InfoPopover>}
            </span>
          </div>
          </>} />
        </div>} />

      <main>
        <div ref={hold.ref} style={hold.style}>
        {useCommunitySort && <p className="hint" role="status">
          {rankingsError ? <>{text('roster.community.unavailable')} <button type="button" className="ghost btn-sm" onClick={() => { setRankingsError(false); setRankingsRetry(attempt => attempt + 1); }}>{text('roster.community.retry')}</button></>
            : !rankings ? text('roster.community.loading')
              : !rankings.roster ? text('roster.community.waiting')
                : communitySort !== 'community-owned' && !rankings.roster.some(row => row.progress) ? text('roster.community.snapshot')
                  : text('roster.community.contributors', { count: rankings.contributors.toLocaleString(locale) })}
        </p>}
        {!shown.length && !recruits.length ? (
          <div className="waiting-box">
            <h2>{searchLoading ? text('roster.loading') : text('roster.noMatch')}</h2>
            {!searchLoading && <>
              <p className="hint">{text('roster.noMatchHint')}</p>
              {/* One press back to a list: the search when there is one (it hides the most),
                  else the filters; then the search field, to type again. */}
              <button type="button" className="primary btn-sm" onClick={() => {
                if (search) update({ q: '' });
                else resetSheet();
                searchInput.current?.focus();
              }}>{search ? text('roster.clearSearch') : text('roster.reset')}</button>
            </>}
          </div>
        ) : shown.length > 0 && (
          <>
            <div className="grid roster-grid op-card-grid" ref={rosterGrid}>
              {shown.slice(0, visibleCount).map((op, index) => (
                <CatalogueLink
                  key={op.name}
                  href={operatorHref(op.name, null)}
                  className="card roster-card rise-in"
                  /* Arrow keys walk the grid (lib/ui/gridArrows); past the rendered batch they
                     render the next one first, so a held key never stops at a batch edge. */
                  onKeyDown={event => gridArrows(event, index, {
                    total: shown.length,
                    ensureRendered: next => flushSync(() => setVisibleCount(count => Math.max(count, Math.ceil((next + 1) / PAGE_SIZE) * PAGE_SIZE))),
                  })}
                >
                  {(() => {
                  const days = daysUntilRelease(op, clock);
                  // Genuinely far-future operators (outside the coming-soon window) have no
                  // confirmed rarity or class yet in practice: they say "Upcoming" alone.
                  const upcoming = days === null ? op.isFuture : days > COMING_SOON_WINDOW_DAYS;
                  const comingSoon = !upcoming && isComingSoon(days);
                  const recentlyReleased = !upcoming && isDebutAvailable(op, clock);
                  const sorted = birthdayToday !== undefined ? rosterBirthdayLabel(sortValue?.(op), birthdayToday, birthdayWords, locale)
                    : sortField === 'releaseDate' ? rosterReleaseDate(op, siteServer, locale, showUnreleased && isUnreleased(op, days), qualifier) ?? text('roster.unknown')
                    : statSort ? rosterStatText(op, statSort, text)
                    : profileSort ? op.bio?.[profileSort]?.label ?? text('roster.unknown')
                    : communitySort && rankings?.roster ? (() => {
                      const value = sortValue?.(op);
                      return `${value === undefined ? '—' : `${value.toFixed(1)}%`} ${text(`sort.${selectedSort.value}`).replace(/ ?%$/, '')}`;
                    })() : null;
                                    // Under a Limited or Welfare pick, where the operator comes from and
                  // when a Limited one may return; no other method has a line.
                  const limited = obtainValues.includes('limited') && op.obtain?.methods.includes('limited')
                    ? siteServer === 'en'
                      ? limitedOperatorNote(op, limitedBannerInfo[op.name], celebrationBannerDates, clock)
                      : regionalLimitedNote(limitedBannerInfo[op.name], clock, siteServer)
                    : null;
                  const obtainNote = limited ? limitedNoteText(limited)
                    : obtainValues.includes('welfare') ? op.obtain?.welfare?.note ?? null : null;
                    return <OperatorCard
                      name={official.operator(op.name) ?? op.name} lang={official.operator(op.name) ? official.lang : undefined}
                      rarity={upcoming ? null : op.rarity} portrait={portraits?.[op.name]} icon={getOperatorIconPath(op)}
                      classIcon={op.class && getClassIconPath(op.class)} className={op.class && !upcoming ? classWord(op.class) : undefined}
                      branchIcon={op.branch && getBranchIconPath(op.branch)}
                      branch={upcoming ? text('roster.upcoming') : official.branch(op.branch) ?? op.branch}
                      branchLang={!upcoming && official.branch(op.branch) ? official.lang : undefined}
                      tag={comingSoon ? <p className="hint roster-release-tag"><span className="roster-release-days">{operatorReleaseLabel(op, clock)}</span></p>
                        : recentlyReleased ? <p className="hint roster-release-tag roster-release-tag-available">{text('roster.nowAvailable')}</p> : null}
                    >
                      {sorted && <p className="hint">{sorted}</p>}
                      {factionFilter !== 'all' && !upcoming && <p className="hint roster-faction-match-tag"><b>
                        {(() => {
                          const equivalents = factionValues.flatMap(expandFactionAliases);
                          if (op.faction && equivalents.includes(op.faction)) return 'Main Faction';
                          if ((op.umbrellaFactions || []).some((f) => equivalents.includes(f))) return 'Umbrella Faction';
                          if ((op.connectedFactions || []).some((f) => equivalents.includes(f))) return 'Connected Faction';
                          return null;
                        })()}
                      </b></p>}
                      {obtainNote && !upcoming && <p className="hint roster-obtain-note">{obtainNote.replace(/ \u2014 /g, '\u00a0\u2014 ')}</p>}
                    </OperatorCard>;
                  })()}
                </CatalogueLink>
              ))}
            </div>
            <LoadOnScroll shown={visibleCount} total={shown.length} onMore={() => setVisibleCount((c) => c + PAGE_SIZE)} />
          </>
        )}
        {recruits.length > 0 && <TemporaryCards operators={recruits} />}
        </div>
      </main>
    </>
  );
}

export const getStaticProps = withPageRows(withContentPage<Props>("/operators", async () => {
  // This page only ever reads name/rarity/class/branch/faction/
  // release timing and the small biography projection -- getAllOperators()
  // returns every operator's ENTIRE record (all skills' per-level/
  // per-mastery text, talents, modules, base stats, promotion tables,
  // full bios, voice credits, ...), almost none of which this page
  // touches. Trimming down to just what's used keeps the page's data
  // payload from ballooning with data that's never rendered here.
  // howToObtain specifically isn't read anywhere on this page (that's
  // the dedicated Obtain Method page's job) -- nulled out rather than
  // carried along unused.
  const operators: RosterOperator[] = getAllOperators().map((op) => ({
    name: op.name,
    rarity: op.rarity,
    class: op.class,
    branch: op.branch,
    ...rosterMetadata(op),
    faction: op.faction,
    umbrellaFactions: op.umbrellaFactions || [],
    connectedFactions: op.connectedFactions || [],
    howToObtain: null,
    ...(() => {
      // The Obtain filter's answer, so the record itself need not travel.
      const methods = obtainMethodsOf(op.howToObtain);
      const welfare = welfareSourceOf(op.howToObtain);
      return methods.length ? { obtain: { methods, ...(welfare ? { welfare } : {}) } } : {};
    })(),
    isFuture: op.isFuture ?? false,
    ...portraitStatus(op),
    ...(op.sourceRegion ? { sourceRegion: op.sourceRegion } : {}),
    ...(op.releaseAt ? { releaseAt: op.releaseAt } : {}),
    ...(op.releaseEstimate ? { releaseEstimate: op.releaseEstimate } : {}),
    ...(op.releaseTiming ? { releaseTiming: op.releaseTiming } : {}),
    ...(op.availableUntil ? { availableUntil: op.availableUntil } : {}),
    characterInfo: op.characterInfo ? { 'Release Date': op.characterInfo['Release Date'] || '' } : null,
  }));
  /**
   * Every class and branch this page draws a chip for has art on disk.
   *
   * getClassIconPath and getBranchIconPath are unguarded: they build
   * `/branch-icons/<name>.webp` out of a name and return it whether the file
   * exists or not, so a gap is a 404 that renders as a broken square and
   * reports nothing. That is how Supportive Ranger -- Pedro's branch, and the
   * only one of the 72 with no icon -- sat visibly broken in the branch filter
   * with a green build. A missing icon fails the build now instead.
   *
   * Checked here rather than in the helper because the helper runs on the
   * client too, and this is the page that enumerates the whole set: the chips
   * come from the same operator list this projection is built from.
   */
  const artFor = (folder: string, names: Iterable<string>) => {
    const have = new Set(publicFiles(folder).map((file) => path.parse(file).name));
    return [...names].filter((n) => !have.has(n));
  };
  const classes = new Set(operators.map((op) => op.class).filter((c): c is string => !!c));
  const branchNames = new Set(operators.map((op) => op.branch).filter((b): b is string => !!b));
  const noArt = [
    ...artFor('class-icons', classes).map((n) => `class-icons/${n}.webp`),
    ...artFor('branch-icons', branchNames).map((n) => `branch-icons/${n}.webp`),
  ];
  if (noArt.length) {
    throw new Error(
      `operators: ${noArt.length} class/branch icon(s) the roster renders do not exist: ${noArt.join(', ')}. `
      + 'Run scripts/build/build-branch-icons.mjs, which fetches the missing ones from prts.wiki by the '
      + "branch's own subProfessionId.",
    );
  }

  // `now`, the release-date countdowns' first paint, is the request's clock from
  // contentPageClock (lib/content/pageClock.ts). The component re-picks the reader's
  // real time on mount (see the clock state above) and keeps the badge live.
  const banners = getAllHeadhuntingBanners();
  const limitedBannerInfo = getLimitedBannerInfoLookup(banners);
  const celebrationBannerDates = getCelebrationBannerDates(banners);
  const forecasts = rosterReleaseForecasts(operators, banners);
  return { props: {
    operators: operators.map(op => (forecasts[op.name] ? { ...op, releaseForecast: forecasts[op.name] } : op)),
    temporaryOperators: getTemporaryOperators().map(temporaryRosterRow),
    limitedBannerInfo, celebrationBannerDates, releaseScheduleResolved: true,
    regionalRosters: await buildRegionalRosters(banners),
  } };
}, { finalize: async props => {
  if (!props.temporaryOperators) {
    const { records } = await shippedOperatorDirectory();
    props = { ...props, temporaryOperators: records.map(temporaryRosterRow) };
  }
  // Workers ship the same public roster fields as a static asset so an older live
  // content release can use new filters and sorts before its next scheduled export.
  if (props.operators.some(op => !op.bio || op.stats === undefined || op.combatBonuses === undefined || op.hasUpgradeModule === undefined || op.moduleTypes === undefined || !op.globalModules)) {
    const { communityOperators } = await import('@/lib/community/catalogues');
    const catalogue = new Map((await communityOperators()).map(op => [op.name, op.roster]));
    props = { ...props, operators: props.operators.map(op => {
      const metadata = catalogue.get(op.name);
      return metadata ? { ...metadata, ...op } : op;
    }) };
  }
  const { rosterPortraits } = await import('@/lib/operators/rosterPortraits');
  props = await withRegionalRosters({ ...props, portraits: await rosterPortraits() });
  // Older content releases lack the calendar provenance marker. Resolve those
  // records once on the server; newly compiled releases already carry it.
  if (props.releaseScheduleResolved) return props;
  const { resolveOperatorDebut } = await import('@/lib/operators/operatorReleaseSchedule');
  return { ...props, operators: props.operators.map(op => resolveOperatorDebut(op)), releaseScheduleResolved: true };
} }), ['operators']);
