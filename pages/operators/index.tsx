import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { filterValues, toggleFilter } from '@/lib/operators/rosterFilters';
import { sortClasses } from '@/lib/operators/classOrder';
import { GetStaticProps } from 'next';
import path from 'path';
import CatalogueLink from '@/components/ui/CatalogueLink';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { gridArrows } from '@/lib/ui/gridArrows';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { useReaderClock } from '@/lib/time/readerClock';
import { DAY_MS, serverCalendarTime } from '@/lib/time/servers.mjs';
import { useSiteServer } from '@/lib/time/siteServer';
import { getAllOperators } from '@/lib/operators/operators';
import { portraitStatus } from '@/lib/operators/operatorPortrait';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { getClassIconPath, getBranchIconPath } from '@/lib/operators/classBranchIcons';
import { isDebutAvailable, operatorRelease, operatorReleaseLabel } from '@/lib/operators/operatorAvailability';
import {
  LIMITED_SUBTYPES, OBTAIN_METHODS, WELFARE_SUBTYPES, obtainFilter, obtainMethodsOf, welfareMatches, welfareSourceOf,
} from '@/lib/operators/obtainMethods';
import { getLimitedBannerInfoLookup, getCelebrationBannerDates, type LimitedOperatorInfo } from '@/lib/gacha/limitedBannerType';
import { getAllHeadhuntingBanners } from '@/lib/gacha/headhuntingBannerData';
import { rosterReleaseForecasts } from '@/lib/operators/rosterReleaseForecast';
import { limitedOperatorNote } from '@/lib/gacha/limitedRerunNotes';
import { operatorSearchMatcher } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import { operatorBelongsToFaction, expandFactionAliases } from '@/lib/operators/factionAliases';
import { publicFiles } from '@/lib/assets/publicAssets';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import PageHeader from '@/components/ui/PageHeader';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import InfoPopover from '@/components/ui/InfoPopover';
import OwnedFilter, { countOwned } from '@/components/account/OwnedFilter';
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
  compareRosterValue, effectiveRosterStat, nextRosterBirthday, rosterBirthdayLabel, rosterCommunityValue, rosterMetadata,
  rosterStatBonuses, rosterStatValue, ROSTER_COMMUNITY_SORTS, ROSTER_GENDERS, ROSTER_PROFILE_SORTS, ROSTER_SORT_OPTIONS, ROSTER_STAT_SORTS, type BirthdayWords, type RosterOperator, type RosterSort,
} from '@/lib/operators/rosterSort';
import type { CommunityRosterRankings } from '@/lib/community/rankings';
import { useClassWord } from '@/components/operators/classStrings';

interface Props {
  operators: RosterOperator[];
  releaseScheduleResolved?: boolean;
  /** The Limited operators' banner appearances and the Celebration dates, for the Obtain
   *  filter's Limited notes (days until a rerun), worked out at render from the clock. */
  limitedBannerInfo?: Record<string, LimitedOperatorInfo>;
  celebrationBannerDates?: string[];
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

const NO_LIMITED: Record<string, LimitedOperatorInfo> = {};
const NO_DATES: string[] = [];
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

export default function OperatorsIndex({ operators, limitedBannerInfo = NO_LIMITED, celebrationBannerDates = NO_DATES, now }: Props) {
  /* A release exported before the Obtain filter carries no `obtain` on any operator: the filter
     is not drawn until one does (the nightly content run re-exports every page after a deploy). */
  const hasObtain = useMemo(() => operators.some((op) => op.obtain), [operators]);
  // Every filter and the sort live in the URL query, so a filtered view
  // survives reload and can be shared as a link. The saved-preferences
  // localStorage blob (loaded further down) only fills in keys the URL
  // doesn't carry -- an explicit query string always wins over whatever
  // this browser happened to have saved last time.
  const [search, setSearch] = useQueryState('q');
  const searchInput = useRef<HTMLInputElement>(null);
  /* The pages that work from this roster, in the header's lede; one the site does not
     disclose yet is left out (lib/page-visibility). */
  const discovery = usePageDiscovery();
  const relatedLinks = ([
    { href: '/tools/operator-comparison', label: 'roster.related.compare' },
    { href: '/obtain-method', label: 'roster.related.obtain' },
    { href: '/tools/trends', label: 'roster.related.trends' },
  ] as const).filter(link => pageIsDisclosed(link.href, discovery));
  const { aliases, loading: searchLoading } = useOperatorSearchCatalogue(!!search.trim());
  const searchRank = useMemo(() => operatorSearchMatcher(search, aliases), [search, aliases]);
  const [rarityFilter, setRarityFilter] = useQueryState('rarity', 'all');
  const [classFilter, setClassFilter] = useQueryState('class', 'all');
  const [branchFilter, setBranchFilter] = useQueryState('branch', 'all');
  const [factionFilter, setFactionFilter] = useQueryState('faction', 'all');
  const [genderRaw, setGender] = useQueryState('gender', 'all');
  const genderFilter = ROSTER_GENDERS.find(gender => gender === genderRaw) ?? 'all';
  // How the operator is obtained (lib/operators/obtainMethods), with the sub-type of the two
  // methods that have one: Limited's banner type, and Welfare's source. Not in the saved
  // preferences below: it is a question asked of the list, not a view the reader keeps.
  const [obtainRaw, setObtainRaw] = useQueryState('obtain', '');
  const [obtainTypeRaw, setObtainType] = useQueryState('obtain-type', 'all');
  const rarityValues = useMemo(() => filterValues(rarityFilter), [rarityFilter]);
  const classValues = useMemo(() => filterValues(classFilter), [classFilter]);
  const branchValues = useMemo(() => filterValues(branchFilter), [branchFilter]);
  const factionValues = useMemo(() => filterValues(factionFilter), [factionFilter]);
  const obtainValues = useMemo(() => filterValues(obtainRaw).filter(value => OBTAIN_METHODS.some(method => method.key === value)), [obtainRaw]);
  const subtypeValues = useMemo(() => filterValues(obtainTypeRaw)
    .map(value => value.includes(':') ? value : LIMITED_SUBTYPES.some(type => type === value) ? `limited:${value}` : `welfare:${value}`)
    .filter(value => LIMITED_SUBTYPES.some(type => value === `limited:${type}`) || WELFARE_SUBTYPES.some(source => value === `welfare:${source.label}`)), [obtainTypeRaw]);
  const obtain = obtainValues.length === 1 ? obtainFilter(obtainValues[0]) : null;
  // Owned or not, by the imported account (lib/account/accountStore); ignored without one.
  const [ownedRaw, setOwned] = useQueryState('owned', 'all');
  const owned = ownedFilter(ownedRaw);
  const account = useAccount();
  const ownedNames = useMemo(() => new Set(account?.operators ?? []), [account]);
  // Normalize saved and shared sort values against the available options.
  const [sortDirRaw, setSortDir] = useQueryState('dir');
  const [sortFieldRaw, setSortField] = useQueryState('sort', 'rarity');
  const selectedSort = sortOption(sortFieldRaw);
  const sortField: RosterSort = selectedSort.value;
  const defaultSortDir = defaultSortDirection(sortField);
  const sortDir: SortDir = sortDirRaw === 'asc' || sortDirRaw === 'desc' ? sortDirRaw : defaultSortDir;
  const statSort = ROSTER_STAT_SORTS.find(option => option.value === sortField);
  const profileSort = ROSTER_PROFILE_SORTS.find(option => option.value === sortField)?.value;
  const communitySort = ROSTER_COMMUNITY_SORTS.find(option => option.value === sortField)?.value;
  const useCommunitySort = communitySort !== undefined;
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
  const [showUnreleasedRaw, setShowUnreleasedRaw] = useQueryState('cn');
  const showUnreleased = showUnreleasedRaw === '1';
  const setShowUnreleased = (v: boolean) => setShowUnreleasedRaw(v ? '1' : '');
  const PAGE_SIZE = 30;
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
  const siteServer = useSiteServer();
  // The game's own names in the reader's language, printed on the cards only: search, sort,
  // filters and links keep the English name.
  const official = useOfficialRecordNames();
  const text = useSiteText(OPERATOR_TEXT);
  const accountText = useSiteText(ACCOUNT_TEXT);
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

  /* Every filter but Owned, so the Owned filter can count what each of its options would
     show (components/account/OwnedFilter). */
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
    if (genderFilter !== 'all') list = list.filter(op => (op.bio?.gender ?? 'Unknown') === genderFilter);
    if (obtainValues.length) list = list.filter(op => obtainValues.some(method => {
      if (!op.obtain?.methods.includes(method as typeof OBTAIN_METHODS[number]['key'])) return false;
      const types = subtypeValues.filter(value => value.startsWith(`${method}:`)).map(value => value.slice(method.length + 1));
      const legacy = subtypeValues.filter(value => !value.includes(':'));
      const selected = [...types, ...legacy];
      if (!selected.length) return true;
      if (method === 'limited') return selected.includes(limitedBannerInfo[op.name]?.type ?? '');
      if (method === 'welfare') return selected.some(type => welfareMatches(op.obtain?.welfare, type));
      return true;
    }));
    if (search.trim()) {
      list = list.filter((op) => Number.isFinite(searchRank(op)));
    }
    return list;
  }, [operators, showUnreleased, rarityValues, classValues, branchValues, factionValues, genderFilter, obtainValues, subtypeValues, limitedBannerInfo, search, searchRank, clock]);
  const ownedCounts = useMemo(() => countOwned(matching, (op) => ownedNames.has(op.name)), [matching, ownedNames]);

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
  const shown = useDeferredValue(filtered);
  /* A chip filter the reader presses slides the cards that stay on screen to their new places
     (lib/ui/useGridFlip). Not the search, which reorders on every key, nor the sort, which
     reshuffles the whole roster so almost nothing stays on screen. Deferred with the list,
     so it changes in the render that draws the new grid. */
  const rosterGrid = useRef<HTMLDivElement>(null);
  useGridFlip(rosterGrid, useDeferredValue(JSON.stringify([rarityFilter, classFilter, branchFilter, factionFilter, genderFilter, obtainRaw, obtainTypeRaw, showUnreleased, ownedRaw])));

  // The phone's Filters sheet (components/ui/FilterSheet): one chip per filter that is on,
  // and a hold over the list so a filter pressed in the sheet cannot clamp the reader.
  const hold = useSwitchHold('operators');
  const activeFilters: ActiveFilter[] = [
    ...rarityValues.map(value => ({ key: `rarity:${value}`, label: `${value}★`, remove: () => setRarityFilter(toggleFilter(rarityFilter, value)) })),
    ...classValues.map(value => ({ key: `class:${value}`, label: classWord(value), remove: () => setClassFilter(toggleFilter(classFilter, value)) })),
    ...branchValues.map(value => ({ key: `branch:${value}`, label: value, remove: () => setBranchFilter(toggleFilter(branchFilter, value)) })),
    ...factionValues.map(value => ({ key: `faction:${value}`, label: official.factionName(value), remove: () => setFactionFilter(toggleFilter(factionFilter, value)) })),
    ...(genderFilter !== 'all' ? [{ key: 'gender', label: genderFilter, remove: () => setGender('all') }] : []),
    ...obtainValues.map(value => ({ key: `obtain:${value}`, label: OBTAIN_METHODS.find(method => method.key === value)?.label ?? value, remove: () => setObtainRaw(filterValues(toggleFilter(obtainRaw, value)).join(',')) })),
    ...subtypeValues.map(value => ({ key: `subtype:${value}`, label: value.slice(value.indexOf(':') + 1), remove: () => setObtainType(subtypeValues.filter(type => type !== value).join(',') || 'all') })),
    ...(showUnreleased ? [{ key: 'cn', label: text('roster.showCn'), remove: () => setShowUnreleased(false) }] : []),
    ...(account && owned !== 'all' ? [{ key: 'owned', label: accountText(owned === 'owned' ? 'owned.owned' : 'owned.missing'), remove: () => setOwned('all') }] : []),
  ];
  /** The sheet's Reset: every filter a chip shows (the search keeps its own ×). */
  function resetSheet() {
    setRarityFilter('all'); setClassFilter('all'); setBranchFilter('all'); setFactionFilter('all'); setGender('all');
    setObtainRaw(''); setObtainType('all'); setShowUnreleased(false); setOwned('all');
  }

  function resetFilters() {
    setSearch('');
    setRarityFilter('all');
    setClassFilter('all');
    setBranchFilter('all');
    setFactionFilter('all');
    setGender('all');
    setObtainRaw('');
    setObtainType('all');
    setShowUnreleased(false);
    setOwned('all');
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
  // the useQueryState setters means the restored view also lands in
  // the address bar, ready to share.
  const router = useRouter();
  const savedPrefsAppliedRef = useRef(false);
  useEffect(() => {
    if (!router.isReady || savedPrefsAppliedRef.current) return;
    // A client navigation can mount this page before routeChangeComplete.
    // useQueryState consumes that landing event; restore saved choices after
    // it, so the bare roster link cannot overwrite them with its defaults.
    const timer = window.setTimeout(() => {
      savedPrefsAppliedRef.current = true;
      try {
        const saved = localStorage.getItem('operatorsFilters');
        if (!saved) return;
        const parsed = JSON.parse(saved);
        const inUrl = (key: string) => typeof router.query[key] === 'string' && router.query[key] !== '';
        if (!inUrl('rarity') && parsed.rarityFilter) setRarityFilter(parsed.rarityFilter);
        if (!inUrl('class') && parsed.classFilter) setClassFilter(parsed.classFilter);
        if (!inUrl('branch') && parsed.branchFilter) setBranchFilter(parsed.branchFilter);
        if (!inUrl('faction') && parsed.factionFilter) setFactionFilter(parsed.factionFilter);
        if (!inUrl('gender') && parsed.genderFilter) setGender(parsed.genderFilter);
        if (!inUrl('dir') && !inUrl('sort') && parsed.sortDir) setSortDir(parsed.sortDir);
        if (!inUrl('sort') && parsed.sortField) setSortField(parsed.sortField);
        if (!inUrl('cn') && typeof parsed.showUnreleased === 'boolean') setShowUnreleased(parsed.showUnreleased);
      } catch {
        // Corrupted or unavailable -- just fall back to defaults.
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // The setters from useQueryState are stable; router.query is read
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
        JSON.stringify({ rarityFilter, classFilter, branchFilter, factionFilter, genderFilter, sortDir: sortDirRaw, sortField, showUnreleased })
      );
    } catch {
      // Not persisted this session -- not worth failing over.
    }
  }, [search, rarityFilter, classFilter, branchFilter, factionFilter, genderFilter, sortDirRaw, sortField, showUnreleased]);

  return (
    <>
      <PageMeta title={text('roster.metaTitle')} description={text('roster.metaDescription')} path="/operators" />

      <PageHeader stickyActions eyebrow={text('roster.eyebrow')} title={text('roster.title')}
        sub={<>
          {/* The count changes with every filter and with Show CN. It has a line of its own, as
              tall as its longest wording at the whole roster's count (hidden copies in the
              same cell: roster.css), so a filter press never rewraps the lede. */}
          <span className="roster-lede-count">
            <span role="status">{text(showUnreleased ? 'roster.countCN' : 'roster.countGlobal', { count: shown.length.toLocaleString(locale) })}</span>
            {(['roster.countGlobal', 'roster.countCN'] as const).map(key => <span key={key} aria-hidden="true">{text(key, { count: operators.length.toLocaleString(locale) })}</span>)}
          </span>
          {/* Always drawn, empty or not: the pages arrive after the first paint (roster.css). */}
          <span className="roster-lede-links">
            {relatedLinks.map(link => <span key={link.href}><Link prefetch={false} href={link.href}>{text(link.label)}</Link></span>)}
          </span>
        </>}

        actions={<div className="roster-controls operator-roster-controls">
          <SearchInput inputRef={searchInput} className="roster-search" label={text('roster.search')} name="operator-search" placeholder={text('roster.searchPlaceholder')} value={search} onChange={setSearch} />

          {/* On a phone everything but the search folds into the Filters sheet. */}
          <FilterSheet controlsClassName="roster-controls" active={activeFilters} onReset={resetSheet} hold={hold} controls={<>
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
                  onClick={() => setRarityFilter(toggleFilter(rarityFilter, String(r)))}
                >
                  {r}★
                </button>
              ))}
            </div>

            <div className="roster-button-group" role="group" aria-label={text('roster.class')}>
              {classes.map((c) => {
                const iconPath = getClassIconPath(c);
                return (
                  <button
                    type="button"
                    key={c}
                    className="filter-chip roster-icon-chip"
                    aria-label={classWord(c)}
                    aria-pressed={classValues.includes(c)}
                    onClick={() => setClassFilter(toggleFilter(classFilter, c))}
                  >
                    {iconPath && <OperatorGameIcon src={iconPath} label={classWord(c)} size={24} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="roster-filter-row">
          <StyledSelect multiple className="roster-branch" label={text('roster.subclass')} value={branchValues}
            onChange={values => setBranchFilter(values.join(',') || 'all')} placeholder={text('roster.allSubclasses')}
            options={branches.map(branch => ({ value: branch, label: official.branchName(branch), group: operators.find(op => op.branch === branch)?.class ?? '' }))
              .sort((a, b) => classes.indexOf(a.group) - classes.indexOf(b.group) || a.label.localeCompare(b.label))}
            renderOption={option => <>{getBranchIconPath(option.value) && <span aria-hidden="true"><OperatorGameIcon src={getBranchIconPath(option.value)!} label={option.label} size={20} /></span>}<span>{option.label}</span></>} />

          <StyledSelect multiple className="roster-faction" label={text('roster.faction')} value={factionValues}
            onChange={values => setFactionFilter(values.join(',') || 'all')} placeholder={text('roster.allFactions')}
            options={factions.map(f => ({ value: f, label: official.factionName(f), lang: official.faction(f) ? official.lang : 'en' }))}
            renderOption={option => <span lang={option.lang}>{option.label}</span>} />
          <StyledSelect label={text('roster.gender')} value={genderFilter} onChange={setGender}
            options={[{ value: 'all', label: text('roster.allGenders') }, ...ROSTER_GENDERS.map(value => ({ value, label: text(`gender.${value}`) }))]} />
          {hasObtain && <StyledSelect multiple className="roster-obtain" label={text('roster.obtain')} value={obtainValues}
            onChange={values => setObtainRaw(values.join(','))} placeholder={text('roster.anyObtain')}
            options={OBTAIN_METHODS.map(method => ({ value: method.key, label: text(`obtain.${method.key}`) }))} />}
          {hasObtain && obtainValues.some(value => value === 'limited' || value === 'welfare') && (
            <StyledSelect multiple className="roster-obtain" label={text('roster.subtype')} value={subtypeValues}
              onChange={values => setObtainType(values.join(',') || 'all')} placeholder={text('roster.anySubtype')}
              options={[
                ...(obtainValues.includes('limited') ? LIMITED_SUBTYPES.map(type => ({ value: `limited:${type}`, label: text(`limited.${type}`), group: text('roster.limitedType') })) : []),
                ...(obtainValues.includes('welfare') ? WELFARE_SUBTYPES.map(source => ({ value: `welfare:${source.label}`, label: WELFARE_KEYS[source.label] ? text(WELFARE_KEYS[source.label]) : source.label, group: text('roster.welfareSource') })) : []),
              ]} />
          )}

          <button
            type="button"
            className="filter-chip"
            aria-pressed={showUnreleased}
            onClick={() => setShowUnreleased(!showUnreleased)}
          >
            {text('roster.showCn')}
          </button>

          <OwnedFilter label={text('roster.owned')} value={owned} onChange={setOwned} account={account} counts={ownedCounts} />
          </div>

          <div className="roster-sort-row" role="group" aria-label={text('roster.sortGroup')}>
            <StyledSelect className="roster-sort-picker" label={text('roster.sortBy')} value={sortField}
              options={ROSTER_SORT_OPTIONS.map(option => ({ ...option, label: text(`sort.${option.value}`), ...('group' in option ? { group: text(`sort.group.${option.group as 'Stats' | 'Profile' | 'Community'}`) } : {}) }))} menuMaxHeight={720} onChange={value => {
              setSortField(value);
              if (value === 'birthday' || defaultSortDirection(value) !== defaultSortDir) setSortDir('');
            }} />
            <button
              type="button"
              className="ghost roster-sort-direction"
              data-dir={sortDir}
              onClick={() => setSortDir(sortDir === 'desc' ? 'asc' : 'desc')}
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
        {shown.length === 0 ? (
          <div className="waiting-box">
            <h2>{searchLoading ? text('roster.loading') : text('roster.noMatch')}</h2>
            {!searchLoading && <>
              <p className="hint">{text('roster.noMatchHint')}</p>
              {/* One press back to a list: the search when there is one (it hides the most),
                  else the filters; then the search field, to type again. */}
              <button type="button" className="primary btn-sm" onClick={() => {
                if (search) setSearch('');
                else resetSheet();
                searchInput.current?.focus();
              }}>{search ? text('roster.clearSearch') : text('roster.reset')}</button>
            </>}
          </div>
        ) : (
          <>
            <div className="grid roster-grid" ref={rosterGrid}>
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
                  <div className={`avatar${op.rarity ? ` tier-${rarityLevel(op.rarity)}` : ''}`}>
                    {/* The link is named by its visible name, not the picture's alt as well. */}
                    <Image src={getOperatorIconPath(op)} alt="" fill sizes="(max-width: 600px) 33vw, 160px" />
                    {op.class && getClassIconPath(op.class) && (
                      <span className="roster-class-mark">
                        <OperatorGameIcon src={getClassIconPath(op.class)!} label={classWord(op.class)} size={22} />
                        <span className="roster-class-mark-label" aria-hidden="true">{classWord(op.class)}</span>
                      </span>
                    )}
                  </div>
                  <p className="op-name" lang={official.operator(op.name) ? official.lang : undefined}>{official.operator(op.name) ?? op.name}</p>
                  {birthdayToday !== undefined && <p className="hint roster-class-branch">{rosterBirthdayLabel(sortValue?.(op), birthdayToday, birthdayWords, locale)}</p>}
                  {statSort && <p className="hint roster-class-branch">{rosterStatText(op, statSort, text)}</p>}
                  {profileSort && <p className="hint roster-class-branch">{op.bio?.[profileSort]?.label ?? text('roster.unknown')}</p>}
                  {communitySort && rankings?.roster && <p className="hint roster-class-branch">
                    {(() => { const value = sortValue?.(op); return value === undefined ? '—' : `${value.toFixed(1)}%`; })()} {text(`sort.${selectedSort.value}`).replace(/ ?%$/, '')}
                  </p>}
                  {(() => {
                    const days = daysUntilRelease(op, clock);
                    const comingSoon = isComingSoon(days);
                    const recentlyReleased = isDebutAvailable(op, clock);
                    // Genuinely far-future operators (outside the
                    // coming-soon window) have no confirmed rarity/class
                    // yet in practice -- keep the existing text-only
                    // display for them, unchanged.
                    if ((days === null ? op.isFuture : days > COMING_SOON_WINDOW_DAYS)) {
                      return <p className="hint roster-class-branch">{text('roster.upcoming')}</p>;
                    }
                    return (
                      <>
                        <p className="hint roster-class-branch">
                          {op.rarity ? <Rarity n={rarityLevel(op.rarity)} /> : null}
                          {/* The branch glyph is white art: drawn as a mask in the line's own
                              ink (OperatorGameIcon), not as an image, or the light theme shows
                              it white on white. The class glyph is the portrait's class mark. */}
                          {/* The branch glyph and its name are one flex item, so they wrap together. */}
                          <span className="roster-branch-label">
                            {op.branch && getBranchIconPath(op.branch) && (
                              <OperatorGameIcon src={getBranchIconPath(op.branch)!} label={official.branchName(op.branch)} size={16} />
                            )}
                            {official.branch(op.branch) ? <span lang={official.lang}>{official.branch(op.branch)}</span> : op.branch}
                          </span>
                        </p>
                        {factionFilter !== 'all' && (
                          <p className="hint roster-faction-match-tag">
                            <b>
                              {(() => {
                                const equivalents = factionValues.flatMap(expandFactionAliases);
                                if (op.faction && equivalents.includes(op.faction)) return 'Main Faction';
                                if ((op.umbrellaFactions || []).some((f) => equivalents.includes(f))) return 'Umbrella Faction';
                                if ((op.connectedFactions || []).some((f) => equivalents.includes(f))) return 'Connected Faction';
                                return null;
                              })()}
                            </b>
                          </p>
                        )}
                        {(() => {
                          // Under a Limited or Welfare pick, where the operator comes from and
                          // when a Limited one may return; no other method has a line.
                          const limited = obtain === 'limited' ? limitedOperatorNote(op, limitedBannerInfo[op.name], celebrationBannerDates, clock) : null;
                          const note = limited ? limitedNoteText(limited)
                            : obtain === 'welfare' ? op.obtain?.welfare?.note ?? null : null;
                          return note ? <p className="hint roster-obtain-note">{note.replace(/ \u2014 /g, '\u00a0\u2014 ')}</p> : null;
                        })()}
                        {comingSoon && (
                          <p className="hint roster-release-tag">
                            <span className="roster-release-days">{operatorReleaseLabel(op, clock)}</span>
                          </p>
                        )}
                        {recentlyReleased && <p className="hint roster-release-tag roster-release-tag-available">{text('roster.nowAvailable')}</p>}
                      </>
                    );
                  })()}
                </CatalogueLink>
              ))}
            </div>
            <LoadOnScroll shown={visibleCount} total={shown.length} onMore={() => setVisibleCount((c) => c + PAGE_SIZE)} />
          </>
        )}
        </div>
      </main>
    </>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/operators", async () => {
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
    limitedBannerInfo, celebrationBannerDates, releaseScheduleResolved: true,
  } };
}, { finalize: async props => {
  // Workers ship the same public roster fields as a static asset so an older live
  // content release can use the new sorts before its next scheduled export.
  if (props.operators.some(op => !op.bio || op.stats === undefined || op.combatBonuses === undefined || op.hasUpgradeModule === undefined)) {
    const { communityOperators } = await import('@/lib/community/catalogues');
    const catalogue = new Map((await communityOperators()).map(op => [op.name, op.roster]));
    props = { ...props, operators: props.operators.map(op => {
      const metadata = catalogue.get(op.name);
      return metadata ? { ...metadata, ...op } : op;
    }) };
  }
  // Older content releases lack the calendar provenance marker. Resolve those
  // records once on the server; newly compiled releases already carry it.
  if (props.releaseScheduleResolved) return props;
  const { resolveOperatorDebut } = await import('@/lib/operators/operatorReleaseSchedule');
  return { ...props, operators: props.operators.map(op => resolveOperatorDebut(op)), releaseScheduleResolved: true };
} });
