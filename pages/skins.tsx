import { useRegionalTime } from '@/lib/time/useRegionalTime';
import PageMeta from '@/components/layout/PageMeta';
import { regionalSkinWindows, withLightRegionalTable, type RegionalSchedules } from '@/lib/time/regional';
import { SERVER_TIME } from '@/lib/time/servers.mjs';
import { withContentPage } from '@/lib/content/server';
import { readShippedTable } from '@/lib/content/shippedTable';
import { GetStaticProps } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useReaderClock } from '@/lib/time/readerClock';
import { getAllSkins } from '@/lib/skins/skins';
import { useSkinGalleryState } from '@/lib/skins/useSkinGalleryState';
import { Skin } from '@/lib/skins/skinTypes';
import { compareUpcomingSkins, isUpcomingSkin, compareCurrentSkins, computeSkinCountdowns, dataminedSkinDebut, getSkinWindows, isAvailableNow, skinKey, skinWindowTiming, type EventRewardCatalogue, type EventStoreCatalogue, type SkinWindow } from '@/lib/skins/skinAvailability';
import { useTimingQualifier } from '@/components/ui/useTimingQualifier';
import { formatShortDate } from '@/lib/i18n/dateFormat';
import { useSiteLocale } from '@/lib/i18n/useSiteText';
import { useSkinText } from '@/components/skins/useSkinText';
import { withSlots, slot } from '@/components/pulls/withSlots';
import { gridArrows } from '@/lib/ui/gridArrows';
import { assertSkinMatching } from '@/lib/schedule/scheduleSkinMatch';
import { seriesKey, skinSeriesOptions } from '@/lib/skins/skinSeriesConfig';
import { SKIN_SOURCES, skinAcquisition, skinSource } from '@/lib/skins/skinSource';
import { acquisitionText } from '@/lib/skins/acquisitionText';
import { parsePrices, formatPrices } from '@/lib/skins/skinPrice';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import OwnedFilter, { countOwned } from '@/components/account/OwnedFilter';
import { ownedFilter, useAccount } from '@/lib/account/accountStore';
import { skinPlanKeys, useSkinPlan } from '@/lib/skins/skinPlan';
import StyledSelect from '@/components/ui/StyledSelect';
import FilterSheet, { type ActiveFilter } from '@/components/ui/FilterSheet';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import SkinDetailDialog from '@/components/skins/SkinDetailDialog';
import { skinDynamicArt } from '@/lib/skins/dynamicArt';
import { withSkinDynamicArt, loadDynamicArtIndex } from '@/lib/skins/dynamicArtFallback';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialSkinText } from '@/lib/i18n/useOfficialSkinText';
import { getAllEvents } from '@/lib/schedule/schedule';
import { matchesSearch, searchRelevance } from '@/lib/search/searchNormalize';

interface Props {
  skins: Skin[];
  /** Every acquisition window, from the release's tables (getSkinWindows in getStaticProps).
   *  Required: the page used to rebuild them from bundled copies when a payload lacked them. */
  availabilityWindows: SkinWindow[];
  __contentTables?: { 'regional-schedules'?: RegionalSchedules };
  /** The build's clock, in unix milliseconds, rounded to the minute. */
  now: number;
  /** Each animated outfit's model.json, by skin id (data/dynamic-art.json, lib/skins/dynamicArt.ts):
   *  only the outfits that have one. Absent from a release compiled before animated art, where
   *  every outfit then opens as a still picture, as it did. */
  dynamicArt?: Record<string, string>;
}

const AVAILABILITY_VALUES = ['', 'now', 'shop', 'reward', 'upcoming', 'fashion'] as const;

export default function SkinsGallery({ skins, now, availabilityWindows, dynamicArt = {} }: Props) {
  const { server, schedule, globalSchedule } = useRegionalTime();
  // The game's own names in the reader's language, on the cards only: search, links and the
  // address keep the English name.
  const official = useOfficialRecordNames();
  // Each series' official name, as the filter's label only: its value, the address and the
  // search keep the site's English series.
  const ownText = useOfficialSkinText();
  const { t, acquisition } = useSkinText();
  const qualifier = useTimingQualifier();
  const locale = useSiteLocale();
  const availabilityOptions = AVAILABILITY_VALUES.map(value => ({ value, label: t(`gallery.availability.${value || 'all'}`) }));
  const sourceOptions = [
    { value: '', label: t('gallery.source.all') },
    ...SKIN_SOURCES.map(value => ({ value, group: t('gallery.source'), label: value === 'shop' ? t('acquisition.shop') : t(`gallery.source.${value}`) })),
  ];
  const sortOptions = [{ value: '', label: t('gallery.sort.catalogue') }, { value: 'available', label: t('gallery.sort.available') }];
  // The open skin lives in the URL, addressed by name (the same key the
  // wishlist already treats as a skin's identity) -- so a specific
  // skin's detail view can be shared as a link. Opening the dialog sets
  // it, closing clears it back out of the query string, and the Skin
  // object itself is just looked up from that name.
  const [query, setQuery] = useSkinGalleryState();
  const activeSkinName = query.skin;
  const setActiveSkinName = (value: string) => setQuery('skin', value);
  const active = useMemo(
    () => (activeSkinName ? skins.find((s) => s.name === activeSkinName) ?? null : null),
    [skins, activeSkinName]
  );
  // The request's clock first, the reader's after mount (lib/time/readerClock.ts).
  const clock = useReaderClock(now, { tickMs: 30_000, onFocus: true });
  // Recompute from acquisition windows even when runtime content contains old
  // build-time availability flags. Initial server/client clocks still agree.
  // Global's windows first; JP and KR move each onto their own sale of the same outfits (lib/time/regional.ts).
  const windows = useMemo(() => {
    const global = regionalSkinWindows(availabilityWindows, globalSchedule, 'en');
    return server === 'en' ? global : regionalSkinWindows(global, schedule, server);
  }, [availabilityWindows, globalSchedule, schedule, server]);
  const availability = useMemo(() => computeSkinCountdowns(new Date(clock), windows), [clock, windows]);
  const sourceFilter = sourceOptions.find(option => option.value && option.value === query.source);
  const sourceValue = sourceFilter?.value ?? '';
  const setSourceFilter = (value: string) => setQuery('source', value);
  const availabilityFilter = query.availability === 'draw' ? '' : query.availability;
  const setAvailabilityFilter = (value: string) => setQuery('availability', value);
  useEffect(() => {
    if (query.availability === 'draw') setQuery('availability', '');
  }, [query.availability, setQuery]);
  const wishlistOnly = query.wishlist;
  const setWishlistOnly = (value: string) => setQuery('wishlist', value);
  // Owned or not, by the imported account's skin ids (lib/account/accountStore); ignored without one.
  const owned = ownedFilter(query.owned);
  const setOwned = (value: string) => setQuery('owned', value === 'all' ? '' : value);
  const account = useAccount();
  const ownedSkins = useMemo(() => new Set(account?.skins ?? []), [account]);
  const shortDate = (value: string) => formatShortDate(new Date(value), locale, { timeZone: SERVER_TIME.en.timeZone, precision: 'monthDay' });
  function availabilityText(skin: Skin, window: ReturnType<typeof availability.get>): string | null {
    const debut = dataminedSkinDebut(skin, window, clock);
    if (debut) return t('gallery.datamined', { date: shortDate(debut) });
    if (!window) return null;
    return window.live ? t('gallery.until', { how: acquisition(window, skin), date: shortDate(window.endAt) })
      : [qualifier(skinWindowTiming(window)), shortDate(window.startAt)].filter(Boolean).join(' · ');
  }

  function openSkin(skin: Skin) { setActiveSkinName(skin.name); }
  function closeSkin() { setActiveSkinName(''); }

  // Keep legacy wishlist links working alongside independent filters.
  const selectedSeriesRaw = query.series;
  const setSelectedSeriesRaw = (value: string) => setQuery('series', value);
  const selectedSeries: string | null = selectedSeriesRaw === '' ? null : selectedSeriesRaw;
  const setSelectedSeries = (v: string | null) => setSelectedSeriesRaw(v ?? '');
  const search = query.q;
  const setSearch = (value: string) => setQuery('q', value);
  const sortRaw = query.sort;
  const setSortRaw = (value: string) => setQuery('sort', value);
  const sortByAvailableDate = sortRaw === 'available';
  const setSortByAvailableDate = (v: boolean) => setSortRaw(v ? 'available' : '');
  const SKIN_PAGE_SIZE = 30;
  const [visibleSkinCount, setVisibleSkinCount] = useState(SKIN_PAGE_SIZE);
  /* The wishlist is the skin plan the Skin Planner and the Pull Planner share
     (lib/skins/skinPlan), by "Operator / Outfit". An entry the first read could not place
     is still the outfit's bare name, so both forms count. */
  const savedKeys = useMemo(() => skinPlanKeys(skins.filter(skin => skin.model).map(skin => ({ ...skin, id: skinKey(skin) }))), [skins]);
  const ownedPlanKeys = useMemo(() => new Set(skins.filter(skin => ownedSkins.has(skin.skinId ?? '')).flatMap(skin => [skinKey(skin), skin.name])), [skins, ownedSkins]);
  const [planIds, setPlanIds] = useSkinPlan(savedKeys, ownedPlanKeys);
  const planned = useMemo(() => new Set(planIds), [planIds]);
  const isWished = useCallback((skin: Skin) => planned.has(skinKey(skin)) || planned.has(skin.name), [planned]);
  const wishCount = useMemo(() => skins.filter(isWished).length, [skins, isWished]);
  function toggleWishlist(skin: Skin) {
    const key = skinKey(skin);
    setPlanIds(isWished(skin) ? planIds.filter((id) => id !== key && id !== skin.name) : [...planIds, key]);
  }

  const seriesOptions = useMemo(() => skinSeriesOptions(skins), [skins]);
  const seriesFiltered = useMemo(() => {
    return skins.filter(skin => {
      if ((wishlistOnly === '1' || selectedSeries === 'WISHLIST') && !isWished(skin)) return false;
      if (selectedSeries && selectedSeries !== 'WISHLIST' && seriesKey(skin.series) !== seriesKey(selectedSeries)) return false;
      if (sourceValue && skinSource(skinAcquisition(skin)) !== sourceValue) return false;
      const window = availability.get(skinKey(skin));
      if (availabilityFilter === 'now') return isAvailableNow(window);
      if (availabilityFilter === 'fashion') return !!skin.fashionReviewDate || windows.some(window => /Fashion Review/i.test(window.label) && window.skinIds.includes(skinKey(skin)));
      if (availabilityFilter === 'upcoming') return isUpcomingSkin(skin, window, clock) && !skin.fashionReviewDate;
      if (['shop', 'reward'].includes(availabilityFilter)) return !!window?.live && window.kind === availabilityFilter;
      return true;
    });
  }, [skins, selectedSeries, sourceValue, isWished, wishlistOnly, availability, availabilityFilter, clock, windows]);
  /* Every filter but Owned, so the Owned filter can count what each of its options would show
     (components/account/OwnedFilter). */
  const matchingSkins = useMemo(() => (!search.trim()
    ? seriesFiltered
    : seriesFiltered.filter((s) => matchesSearch(`${s.model || ''} ${s.name} ${s.series} ${s.release || ''} ${(s.searchAliases || []).join(' ')}`, search))), [seriesFiltered, search]);
  const ownedCounts = useMemo(() => countOwned(matchingSkins, (skin) => ownedSkins.has(skin.skinId ?? '')), [matchingSkins, ownedSkins]);

  const filteredSkins = useMemo(() => {
    const base = account && owned !== 'all' ? matchingSkins.filter((skin) => ownedSkins.has(skin.skinId ?? '') === (owned === 'owned')) : matchingSkins;

    if (availabilityFilter === 'upcoming') return [...base].sort((a, b) => compareUpcomingSkins(a, b, availability));
    const searching = search.trim().length > 0;
    // What can be had now leads the gallery, in the order the Available now tab lists it,
    // and the rest follows in its own order. It had a shelf of its own above the gallery,
    // the same outfits the Available now tab lists, twice on one page (2026-09-29).
    if (!sortByAvailableDate && !searching && !['now', 'shop', 'reward'].includes(availabilityFilter)) {
      const now = base.filter((skin) => isAvailableNow(availability.get(skinKey(skin))))
        .sort((a, b) => compareCurrentSkins(a, b, availability));
      if (!now.length) return base;
      const leading = new Set(now.map(skinKey));
      return [...now, ...base.filter((skin) => !leading.has(skinKey(skin)))];
    }

    return [...base].sort((a, b) => {
      if (searching) {
        const relDiff = searchRelevance(`${a.model || ''} ${a.name}`, search) - searchRelevance(`${b.model || ''} ${b.name}`, search);
        if (relDiff !== 0) return relDiff;
      }
      if (availability.get(skinKey(a))?.live && availability.get(skinKey(b))?.live
        && (sortByAvailableDate || ['now', 'shop', 'reward'].includes(availabilityFilter))) {
        const currentOrder = compareCurrentSkins(a, b, availability);
        if (currentOrder) return currentOrder;
      }
      if (!sortByAvailableDate) return 0;
      const aWindow = availability.get(skinKey(a)), bWindow = availability.get(skinKey(b));
      if (!!aWindow?.live !== !!bWindow?.live) return aWindow?.live ? -1 : 1;
      return (aWindow ? Date.parse(aWindow.live ? aWindow.endAt : aWindow.startAt) : Infinity)
        - (bWindow ? Date.parse(bWindow.live ? bWindow.endAt : bWindow.startAt) : Infinity);
    });
  }, [matchingSkins, account, owned, ownedSkins, search, sortByAvailableDate, availability, availabilityFilter]);

  useEffect(() => {
    setVisibleSkinCount(SKIN_PAGE_SIZE);
  }, [search, selectedSeries, sourceValue, wishlistOnly, availabilityFilter, sortByAvailableDate]);

  // When there's no price, use the same space for the catalogue method.
  // A live window always takes priority, including draws.
  function methodLabel(skin: Skin) {
    const method = skinAcquisition(skin);
    switch (method) {
      case 'login': return t('window.login');
      case 'restoration':
      case 'code': return acquisitionText(skin.howToObtain, official);
      case 'other': return acquisitionText(skin.howToObtain, official) ? t('gallery.source.other') : t('detail.notRecorded');
      case 'shop': return t('acquisition.shop');
      case 'reward': return t('acquisition.reward');
      default: return t(`gallery.source.${method}`);
    }
  }
  function renderSkinCards(list: Skin[], keyPrefix: string) {
    return list.map((skin, i) => {
      const prices = parsePrices(skin.howToObtain);
      const window = availability.get(skinKey(skin));
      const available = isAvailableNow(window);
      const price = window?.live && window.kind === 'draw' ? '' : formatPrices(prices);
      const meta = price || (!window?.live && methodLabel(skin));
      return (
        <button
          key={`${keyPrefix}${skin.series}-${skin.name}-${i}`}
          type="button"
          className="btn-bare skin-card rise-in"
          onKeyDown={(event) => gridArrows(event, i, { ends: true })}
          onClick={() => openSkin(skin)}
        >
          <div className="skin-card-picture">
            <div className="skin-image-wrap">
              {skin.image ? (
                <ResponsiveSkinArtwork src={skin.image} alt="" fill sizes="(max-width: 480px) 170px, 260px" />
              ) : (
                <div className="skin-image-placeholder">{t('gallery.noImage')}</div>
              )}
            </div>
            {/* Always drawn: what it says follows the reader's saved server, and the names of a
                row stay level whether it says anything or not. */}
            <div className="art-meta-strip skin-card-art-meta">
              {available && <strong className="skin-card-available">{t('gallery.nowAvailable')}</strong>}
              {meta && <span className="skin-card-price">{meta}</span>}
            </div>
          </div>
          <div className="skin-card-info">
            <span className="skin-card-operator" lang={official.operator(skin.model) ? official.lang : undefined}>{official.operator(skin.model) ?? skin.model}</span>
            <span className="skin-card-name" lang={official.outfit(skin.skinId) ? official.lang : undefined}>{official.outfit(skin.skinId) ?? skin.name}</span>
            <span className="skin-card-status">{availabilityText(skin, window) ?? t('gallery.unscheduled')}</span>
          </div>
        </button>
      );
    });
  }

  // The phone's Filters sheet (components/ui/FilterSheet): one chip per filter that is on,
  // and a hold over the gallery so a filter pressed in the sheet cannot clamp the reader.
  const hold = useSwitchHold('skins');
  const wishlistOn = wishlistOnly === '1' || selectedSeries === 'WISHLIST';
  const activeFilters: ActiveFilter[] = [
    ...(selectedSeries && selectedSeries !== 'WISHLIST' ? [{ key: 'series', label: ownText.series(selectedSeries) ?? selectedSeries, lang: ownText.series(selectedSeries) ? ownText.lang : undefined, remove: () => setSelectedSeries(null) }] : []),
    ...(sourceFilter ? [{ key: 'source', label: sourceFilter.label, remove: () => setSourceFilter('') }] : []),
    ...(availabilityFilter ? [{ key: 'availability', label: availabilityOptions.find(o => o.value === availabilityFilter)?.label ?? availabilityFilter, remove: () => setAvailabilityFilter('') }] : []),
    ...(account && owned !== 'all' ? [{ key: 'owned', label: owned === 'owned' ? t('gallery.chip.owned') : t('gallery.chip.notOwned'), remove: () => setOwned('all') }] : []),
    ...(wishlistOn ? [{ key: 'wishlist', label: t('gallery.chip.wishlist'), remove: () => { if (selectedSeries === 'WISHLIST') setSelectedSeries(null); setWishlistOnly(''); } }] : []),
  ];
  /** Every filter but the search (the sheet's Reset; Reset filters clears the search too). */
  function resetFilters() {
    setSelectedSeries(null);
    setAvailabilityFilter('');
    setSourceFilter('');
    setWishlistOnly('');
    setOwned('all');
  }

  const wishlistOriginitePrimeTotal = useMemo(() => {
    let total = 0;
    for (const skin of skins) {
      if (!isWished(skin)) continue;
      const prices = parsePrices(skin.howToObtain);
      for (const p of prices) {
        if (p.currency === 'Originite Prime') total += p.amount;
      }
    }
    return total;
  }, [skins, isWished]);

  return (
    <>
      <PageMeta title={t('gallery.title')} description={t('gallery.description')} path="/skins" />

      <PageHeader stickyActions eyebrow={t('gallery.eyebrow')} title={t('gallery.heading')} sub={t('gallery.sub', { count: skins.length })}
        actions={<div className="skins-controls">
            <SearchInput className="skins-search" label={t('gallery.search')} name="skin-search" placeholder={t('gallery.searchPlaceholder')} value={search} onChange={setSearch} />
            {/* On a phone everything but the search folds into the Filters sheet. */}
            <FilterSheet controlsClassName="skins-controls" active={activeFilters} onReset={resetFilters} hold={hold} controls={<>
            <StyledSelect className="skins-source" label={t('gallery.source')} options={sourceOptions} value={sourceValue}
              onChange={value => { hold.capture(); setSourceFilter(value); }} />
            <StyledSelect label={t('gallery.series')} placeholder={t('gallery.allSeries')}
              value={selectedSeries === 'WISHLIST' ? '' : seriesOptions.find(series => seriesKey(series) === seriesKey(selectedSeries)) ?? selectedSeries ?? ''}
              options={[{ value: '', label: t('gallery.allSeries') }, ...seriesOptions.map(series => ({ value: series, label: ownText.series(series) ?? series }))]}
              renderOption={option => <span lang={ownText.series(option.value) ? ownText.lang : undefined}>{option.label}</span>}
              renderValue={option => <span lang={ownText.series(option.value) ? ownText.lang : undefined}>{option.label}</span>}
              onChange={value => setSelectedSeries(value || null)} />
            <StyledSelect label={t('gallery.sort')} value={availabilityFilter === 'upcoming' ? 'upcoming' : sortByAvailableDate ? 'available' : ''}
              options={availabilityFilter === 'upcoming' ? [{value: 'upcoming', label: t('gallery.sort.upcoming')}] : sortOptions} disabled={availabilityFilter === 'upcoming'}
              onChange={value => setSortByAvailableDate(value === 'available')} />
          {/* The filters, then the wishlist at the far end: the roster's and the Skin Planner's
              row, with the owned filter in the same place. */}
          <div className="skins-filter-row">
            <SegmentedControl label={t('gallery.availability')} value={availabilityFilter} options={availabilityOptions} onChange={setAvailabilityFilter} />
            <OwnedFilter label={t('gallery.owned')} value={owned} onChange={setOwned} account={account} counts={ownedCounts} />
            <span className="toolbar-spacer" aria-hidden="true" />
            <button type="button" className="filter-chip skins-wishlist-filter"
              aria-pressed={wishlistOnly === '1' || selectedSeries === 'WISHLIST'} onClick={() => {
                if (selectedSeries === 'WISHLIST') setSelectedSeries(null);
                setWishlistOnly(wishlistOnly === '1' || selectedSeries === 'WISHLIST' ? '' : '1');
              }}>{t('gallery.wishlist')} <span className="filter-chip-count">{wishCount}</span></button>
          </div>
          {(wishlistOnly === '1' || selectedSeries === 'WISHLIST') && <p className="skins-wishlist-total">{withSlots(t('gallery.wishlistTotal', { count: wishCount, op: wishlistOriginitePrimeTotal, link: slot('link') }), { link: <Link prefetch={false} href="/skin-planner">{t('gallery.skinPlanner')}</Link> })}</p>}
            </>} />
        </div>} />

      <main className="skins-results" id="skin-results" tabIndex={-1} aria-label={t('gallery.label')}>
        <div ref={hold.ref} style={hold.style}>
        <div className="skins-result-summary"><span className="hint" role="status">{t('gallery.shown', { shown: filteredSkins.length, total: skins.length })}</span>
          <button type="button" className="ghost btn-sm" disabled={!search && !selectedSeries && !sourceFilter && !availabilityFilter && !wishlistOnly && !(account && owned !== 'all')} onClick={() => { hold.capture(); setSearch(''); resetFilters(); }}>{t('gallery.reset')}</button>
        </div>
        {availabilityFilter === 'fashion' && <p className="skins-acquisition-note">{t('gallery.fashionNote')}</p>}
        {filteredSkins.length === 0 ? (
          // A silent empty grid reads as a broken page, not as "nothing
          // matched" -- same empty-state treatment the roster uses.
          <div className="waiting-box">
            <h2>{t('gallery.none')}</h2>
            <p className="hint">{t('gallery.noneHint')}</p>
          </div>
        ) : (
          <>
            <div className="skin-grid">
              {renderSkinCards(filteredSkins.slice(0, visibleSkinCount), '')}
            </div>
            <LoadOnScroll shown={visibleSkinCount} total={filteredSkins.length}
              onMore={() => setVisibleSkinCount(count => Math.min(count + SKIN_PAGE_SIZE, filteredSkins.length))} />
          </>
        )}
        </div>
      </main>

      {active && (() => {
        const idx = filteredSkins.findIndex((s) => skinKey(s) === skinKey(active));
        const canCycle = idx >= 0 && filteredSkins.length > 1;
        const step = (delta: number) => openSkin(filteredSkins[(idx + delta + filteredSkins.length) % filteredSkins.length]);
        return <SkinDetailDialog skin={active} onClose={closeSkin}
          onPrev={canCycle ? () => step(-1) : undefined}
          onNext={canCycle ? () => step(1) : undefined}
          positionLabel={canCycle ? t('position', { index: idx + 1, total: filteredSkins.length }) : undefined}
          availability={availability.get(skinKey(active))}
          dataminedDebut={dataminedSkinDebut(active, availability.get(skinKey(active)), clock)}
          wishlist={{wished:isWished(active),owned:ownedSkins.has(active.skinId ?? ''),toggle:()=>toggleWishlist(active)}}
          dynamic={active.skinId ? dynamicArt[active.skinId] ?? null : null}
          alternate={active.skinId ? dynamicArt[`${active.skinId}^sp_dyn`] ?? null : null} />;
      })()}

    </>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/skins", async () => {
  const rawSkins = getAllSkins();
  const events = getAllEvents();

  /* Throws if a skin's release text matches two events exactly, or fails source
     hygiene (shop/sanctuary names in `release`, or Crystallization Sanctuary skins
     that match no Contingency Contract event). Pinned historical browser-spec builds
     (ARKPEDIA_BUILD_CHECKS_PASSED=1 against tests/browser/data-pin.json) keep the
     ambiguity check without breaking on older snapshots; live builds, content:export,
     validate-release.mjs, and npm test always enforce full release hygiene. */
  assertSkinMatching(events.map((e) => e.name), rawSkins, {
    checkReleaseHygiene: process.env.ARKPEDIA_EXPORT_CONTENT === '1' || process.env.ARKPEDIA_BUILD_CHECKS_PASSED !== '1',
  });

  const skins = rawSkins;

  // `now`, the countdowns' first paint, is the request's clock from contentPageClock
  // (lib/content/pageClock.ts), rounded to the minute. The component re-picks the
  // reader's real time on mount (see the clock state above).
  const [eventRewards, eventStores] = await Promise.all([
    readShippedTable<EventRewardCatalogue>('event-rewards.json'),
    readShippedTable<EventStoreCatalogue>('event-stores.json'),
  ]);
  const availabilityWindows = getSkinWindows(skins, events, {
    confirmed: (await import('@/data/skin-availability-windows.json')).default,
    rotations: (await import('@/data/skin-shop-rotations.json')).default,
    eventRewards,
    eventStores,
  });
  const dynamicArt = skinDynamicArt(await loadDynamicArtIndex(), skins);
  // The events only size the windows above; the page reads the windows, so they stay here.
  return { props: { skins, availabilityWindows, dynamicArt } };
}, {
  // A release exported before animated art: this deployment's data/dynamic-art.json fills the pointers in.
  finalize: async (props) => {
    // Only reward windows consult event dates and mid-event outfit releases.
    // Global can add official rewards to the catalogue before JP and KR use it.
    const official = props.__contentTables?.['regional-schedules']?.servers.en?.skinWindows ?? [];
    const rewards = [...props.availabilityWindows, ...official].filter(window => window.kind === 'reward');
    return withLightRegionalTable(await withSkinDynamicArt(props), {
      events: rewards.map(window => window.event),
      skinReleases: rewards.flatMap(window => window.skinIds),
    });
  },
});
