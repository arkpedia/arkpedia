import { withPublishedAnnouncements } from '@/lib/gacha/announcementServer';
import PageMeta from '@/components/layout/PageMeta';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';
import { bannerNotice, regionalBanners, withLightRegionalTable } from '@/lib/time/regional';
import { getBannerLineup, isLineupPending, lineupPendingParts } from '@/lib/gacha/bannerLineup';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { packSimulatorPage, restoreSimulatorPage } from '@/lib/gacha/simulatorPageData';
import { useRouter } from 'next/router';
import Image from '@/components/content/ContentImage';
import BannerArtworkFallback, { BannerArtworkThumbnail } from '@/components/gacha/BannerArtworkFallback';
import type { BannerArtworkOperator } from '@/lib/gacha/bannerArtwork';
import { buildBannerArtwork, readBannerShopRows } from '@/lib/gacha/bannerArtworkServer';
import { useContentUrl } from '@/lib/content/context';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { GachaIconPools } from '@/lib/gacha/gachaIconPools';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { bundledSimulatorCatalogue, compatibleSimulatorBanners, projectedObtainFlags, simulatorObtainFlags } from '@/lib/gacha/catalogueServer';
import { celebrationSelection, getDisplayFeaturedSixStarsWithRerun, getMechanicType, HowToObtainLookup, parseBannerDate, serverPoolInputs, selectedBannerConfig, simulatorBannerConfig, simulatorLineup, visibleOtherSixStars } from '@/lib/gacha/realGachaBanners';
import { isBannerLive } from '@/lib/gacha/upcomingBanners';
import { useReaderClock } from '@/lib/time/readerClock';
import { OperatorSeries } from '@/lib/operators/operatorSeries';
import { KernelAdditionLookup } from '@/lib/operators/kernelAdditionDates';
import { ReleaseDateLookup, getReleaseDate } from '@/lib/operators/operatorReleaseDates';
import { getAllOperators } from '@/lib/operators/operators';
import AnnouncedOperatorPreview from '@/components/operators/AnnouncedOperatorPreview';
import OperatorPreviewModal, { type OperatorPreviewItem as PreviewItem } from '@/components/operators/OperatorPreviewModal';
import { createInitialState, GachaState, BannerConfig, PulledItem, GachaItem } from '@/lib/gacha/gachaTypes';
import { doPulls, featuredFourShare, sixStarWeightedPool, fiveStarWeightedPool, simulatorPullable, BASE_RATES, ratesAtPull } from '@/lib/gacha/gachaEngine';
import { useVirtualRows, type VirtualRowLayout } from '@/components/ui/useVirtualRows';
import StyledSelect from '@/components/ui/StyledSelect';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import ModalDialog from '@/components/ui/ModalDialog';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import XButton from '@/components/ui/XButton';
import { historyCsvFilename, pullHistoryCsv } from '@/lib/gacha/historyCsv';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { CATEGORIES, displayCategory, groupSimulatorBanners, type DisplayCategory } from '@/lib/gacha/bannerCategories';
import { bannerTimingParts } from '@/lib/gacha/bannerTimingLabel';
import { BASICS_PAGES, bannerTutorialPages } from '@/components/gacha/BannerTutorial';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { GACHA_TEXT } from '@/components/gacha/strings';
import MetaParts from '@/components/ui/MetaParts';
import { COMMON_TEXT } from '@/components/ui/strings';
import { useTimingLabel } from '@/components/ui/useTimingQualifier';

type Say = SiteText<typeof GACHA_TEXT.messages>;

/** A date label belongs to its server's window, independently of the lineup. */
function BannerDates({ banner }: { banner: HeadhuntingBanner }) {
  const say = useSiteText(GACHA_TEXT);
  const common = useSiteText(COMMON_TEXT);
  const timingLabel = useTimingLabel();
  const parts = bannerTimingParts(banner);
  if (parts.kind === 'withdrawn') return say('date.withdrawn');
  const server = banner.timingServer && banner.timingServer !== 'en'
    ? banner.timingServer.toUpperCase() : common('server.en');
  if (!parts.date) return say('date.unknown', { server });
  if (parts.kind === 'cn') return say('date.cn', { date: parts.date });
  return <MetaParts parts={[server, timingLabel(parts.kind), parts.date]} />;
}

/** What a banner whose lineup is pending says in its place (lib/gacha/bannerLineup.ts): the
 *  announced rate-ups as the announcement names them, or that the lineup is to be confirmed. */
function lineupNote(say: Say, banner: HeadhuntingBanner): string {
  const parts = lineupPendingParts(banner);
  if (parts.kind !== 'announced') return say(`lineup.${parts.kind}`);
  return say('lineup.announced', { groups: parts.groups.map(group => say(`lineup.${group.kind}`, { names: group.names.join(', ') })).join(' · ') });
}

interface Props {
  sharedBannerWindows?: boolean;
  __contentRelease?: { release: string };
  pools: GachaIconPools;
  banners: HeadhuntingBanner[]; // sorted newest-first
  fallbackArtwork?: Record<string, BannerArtworkOperator[]>;
  kernelLookup: KernelAdditionLookup;
  releaseLookup: ReleaseDateLookup;
  kernelExclusiveNames: string[];
  howToObtainLookup: HowToObtainLookup;
  operatorSeriesMap: Record<string, OperatorSeries>;
  /** The request's clock (epoch ms, to the minute), which contentPageClock adds
   *  (lib/content/pageClock.ts): what the server markup and the first client paint
   *  judge LIVE NOW and the Upcoming tab by, before useReaderClock takes over. */
  now: number;
}

const BANNER_ROW_STRIDE = 138;
function bannerRowLayout(element: HTMLDivElement): VirtualRowLayout {
  const stride = parseFloat(getComputedStyle(element).getPropertyValue('--banner-stride'));
  return { columns: 1, rowStride: stride || BANNER_ROW_STRIDE };
}
function historyRowLayout(element: HTMLDivElement): VirtualRowLayout {
  const grid = element.querySelector<HTMLElement>('.gacha-history-grid');
  if (!grid) return { columns: 10, rowStride: 72 };
  const styles = getComputedStyle(grid);
  const columns = styles.gridTemplateColumns.split(' ').length;
  const gap = parseFloat(styles.columnGap) || 0;
  const rowGap = parseFloat(styles.rowGap) || 0;
  return { columns, rowStride: (grid.clientWidth - gap * (columns - 1)) / columns + rowGap };
}

function rarityClass(rarity: number): string {
  if (rarity === 6) return 'pull-six';
  if (rarity === 5) return 'pull-five';
  if (rarity === 4) return 'pull-four';
  return 'pull-three';
}

/** Spark cost for a genuinely Limited six-star drops from 300 to 200
 * once the eligible waiting period has passed since their own release
 * date -- 4 years 10 months for Festival specifically, 3 years 10
 * months for every other series (Celebration, Carnival, Crossover).
 * Checked against the CURRENT BANNER's own date -- not real-world
 * "today" -- consistent with every other chronology check in this
 * simulator (release availability, series eligibility, etc.), since
 * the simulator represents a specific point in the banner timeline,
 * not the actual present moment. */
function getSparkCost(operatorName: string, bannerDate: Date | null, releaseLookup: ReleaseDateLookup, series?: OperatorSeries): number {
  if (!bannerDate) return 300;
  const releaseDate = getReleaseDate(operatorName, releaseLookup);
  if (!releaseDate) return 300;
  const threshold = new Date(releaseDate);
  const [years, months] = series === 'festival' ? [4, 10] : [3, 10];
  threshold.setUTCFullYear(threshold.getUTCFullYear() + years);
  threshold.setUTCMonth(threshold.getUTCMonth() + months);
  return bannerDate >= threshold ? 200 : 300;
}

/* The portrait sits in a face of its own, so the latest pull's reveal (styles/core/motion.css,
   "gacha headhunt") cuts and lights the face, never the <img> that the shared arrival fade
   (lib/ui/imageArrival.ts) runs on. */
function PullIcon({ item }: { item: PulledItem }) {
  return (
    <span className="gacha-pull-face">
      {item.icon
        ? <Image src={item.icon} alt="" className="gacha-pull-icon" width={80} height={80} />
        : <div className="gacha-pull-icon gacha-pull-icon-placeholder">{item.rarity}★</div>}
    </span>
  );
}

function PullTile({ item, onSelect, className = '', label, order }: { item: PulledItem; onSelect: (item: PulledItem) => void; className?: string; label?: string; /** Its place in the latest pull, which times its reveal. */ order?: number }) {
  const say = useSiteText(GACHA_TEXT);
  const values = { label: label ?? '', operator: item.name, rarity: item.rarity };
  const accessibleName = label
    ? say(item.isBonus ? 'pull.tileLabelledBonus' : 'pull.tileLabelled', values)
    : say(item.isBonus ? 'pull.tileBonus' : 'pull.tile', values);
  return (
    <button type="button" data-rarity={item.rarity} className={`gacha-pull-tile rarity-frame ${rarityClass(item.rarity)} ${className}`} style={order === undefined ? undefined : { '--i': order } as CSSProperties} onClick={() => onSelect(item)} aria-label={accessibleName} title={accessibleName}>
      <PullIcon item={item} />
      {order !== undefined && <span className="gacha-result-caption" aria-hidden="true">
        <Rarity n={rarityLevel(item.rarity)} />
        <span>{item.name}</span>
      </span>}
    </button>
  );
}


function PullHistory({ history, onSelect }: { history: PulledItem[]; onSelect: (item: PulledItem) => void }) {
  const entries = useMemo(() => {
    let pullNumber = 0;
    return history.map((item, index) => {
      // A guaranteed bonus is awarded alongside a pull, not as an extra pull.
      if (!item.isBonus) pullNumber += 1;
      return { item, index, pullNumber };
    }).reverse();
  }, [history]);
  const window = useVirtualRows(entries.length, historyRowLayout, { columns: 10, rowStride: 72 }, 3);
  const say = useSiteText(GACHA_TEXT);

  return (
    <div className="gacha-history-list" ref={window.scrollerRef} role="region" aria-label={say('history.label')} tabIndex={0}>
      <div style={{ height: window.before }} aria-hidden="true" />
      <div className="gacha-history-grid">
        {entries.slice(window.firstIndex, window.lastIndex).map(({ item, index, pullNumber }) => (
          <PullTile key={index} item={item} onSelect={onSelect} label={say('pull.number', { number: pullNumber })} />
        ))}
      </div>
      <div style={{ height: window.after }} aria-hidden="true" />
    </div>
  );
}

function FeaturedChip({ item, rarity, percent, tags, count, onSelect }: { item: GachaItem; rarity: 6 | 5 | 4; percent?: number; tags?: ('rateUp' | 'limited')[]; count?: number; onSelect: (item: PreviewItem) => void }) {
  const officialNames = useOfficialRecordNames();
  const say = useSiteText(GACHA_TEXT);
  return (
    <button type="button" className={`btn-bare gacha-featured-chip gacha-featured-chip-${rarity}`} onClick={() => onSelect({ ...item, rarity })} aria-label={say('roster.view', { operator: officialNames.operatorName(item.name) })}>
      <span className="gacha-featured-portrait">
        {item.icon ? (
          <Image src={item.icon} alt="" width={44} height={44} />
        ) : (
          <span className="gacha-pull-icon-placeholder">{rarity}★</span>
        )}
      </span>
      <span className="gacha-featured-info">
        <span className="gacha-featured-name" title={officialNames.operatorName(item.name)}>{officialNames.operatorName(item.name)}</span>
        <span className="gacha-featured-meta">
          {percent !== undefined && <span className="gacha-featured-percent">{percent.toFixed(2)}%</span>}
          {!!count && <span className="gacha-featured-count">{say('roster.owned', { count })}</span>}
        </span>
        {tags?.includes('rateUp') && <span className="gacha-rate-up-tag">{say('tag.rateUp')}</span>}
        {tags?.includes('limited') && <span className="gacha-limited-tag">{say('tag.limited')}</span>}
      </span>
    </button>
  );
}

function BannerDetails({ banner, regional, dateLabel, onClose, onSelect, previewOpen }: {
  banner: BannerConfig;
  regional: boolean;
  dateLabel: React.ReactNode;
  onClose: () => void;
  onSelect: (item: PulledItem) => void;
  previewOpen: boolean;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const say = useSiteText(GACHA_TEXT);

  // `item?.`: a pool entry without an operator is a lineup the engine should have
  // dropped (allocate), and it must not take the whole page down with it.
  const sixOdds = new Map(sixStarWeightedPool(banner).flatMap(({ item, weight }) => (item?.name ? [[item.name, weight] as const] : [])));
  const fiveOdds = new Map(fiveStarWeightedPool(banner).flatMap(({ item, weight }) => (item?.name ? [[item.name, weight] as const] : [])));
  const fourOdds = new Map(banner.fourStarFeatured?.map((op, _, featured) => [op.name, featuredFourShare(banner) / featured.length]));
  const openOperator = (item: GachaItem, rarity: 6 | 5 | 4 | 3) => onSelect({ ...item, rarity, isFeatured: false });
  /* `id` keys the section; `title` is what it says. */
  const featuredGroups: { id: string; title: string; rarity: 6 | 5 | 4; items: GachaItem[]; odds?: Map<string, number>; note?: string }[] = [
    { id: 'six', title: banner.type === 'celebration' ? say('details.availableSix') : say('details.rateUpSix'), rarity: 6, items: banner.sixStarFeatured, odds: sixOdds },
    { id: 'five', title: say('details.rateUpFive'), rarity: 5, items: banner.fiveStarFeatured, odds: fiveOdds, note: banner.type === 'crossover' ? say('details.crossoverNote') : undefined },
    { id: 'four', title: say('details.rateUpFour'), rarity: 4, items: banner.fourStarFeatured ?? [], odds: fourOdds },
    { id: 'returning', title: say('details.returningSix'), rarity: 6, items: banner.rateUpSixStars ?? [], odds: sixOdds, note: say('details.returningNote') },
  ];
  const remainingGroups: { rarity: 6 | 5 | 4 | 3; items: GachaItem[] }[] = [
    { rarity: 6, items: banner.otherSixStarPool },
    { rarity: 5, items: banner.otherFiveStarPool },
    { rarity: 4, items: banner.fourStarPool },
    { rarity: 3, items: banner.threeStarPool },
  ];

  return (
    <ModalDialog
      overlayClassName="gacha-details-overlay"
      className="gacha-details-modal"
      ariaLabelledBy="gacha-details-title"
      dismissible={!previewOpen}
      initialFocusRef={closeButton}
      onClose={onClose}
    >
      <div className="gacha-details-header">
        <div><span className="gacha-pull-preview-rarity">{dateLabel}</span><h2 id="gacha-details-title">{say('details.title')}</h2><p>{regional ? bannerDisplayName(banner.label) : banner.label}</p></div>
        <XButton ref={closeButton} className="gacha-preview-close" onClick={onClose} label={say('details.close')} />
      </div>
      <div className="gacha-details-rates" aria-label={say('details.rates')}>
        {([[6, BASE_RATES.six], [5, BASE_RATES.five], [4, BASE_RATES.four], [3, BASE_RATES.three]] as const).map(([rarity, rate]) => <div key={rarity}><strong><Rarity n={rarity} /></strong><span>{(rate * 100).toFixed(0)}%</span></div>)}
      </div>
      <p className="gacha-details-caption">{say('details.caption')} {regional && say('details.regional')}</p>
      {featuredGroups.filter((group) => group.items.length).map((group) => <section className="gacha-details-section" key={group.id}>
        <h3>{group.title}</h3>
        {group.note && <p className="gacha-details-caption">{group.note}</p>}
        <div className="gacha-details-featured-list">
          {group.items.map((item) => <button key={item.name} type="button" className={`gacha-details-featured gacha-details-rarity-${group.rarity}`} onClick={() => openOperator(item, group.rarity)}>
            {item.icon ? <Image src={item.icon} alt="" width={54} height={54} /> : <span className="gacha-pull-icon-placeholder">{group.rarity}★</span>}
            <span><strong>{item.name}</strong>{group.odds?.has(item.name) && <small>{say('details.share', { percent: ((group.odds.get(item.name) ?? 0) * 100).toFixed(2), rarity: group.rarity })}</small>}</span>
          </button>)}
        </div>
      </section>)}
      <section className="gacha-details-section">
        <h3>{say('details.others')}</h3>
        {remainingGroups.map(({ rarity, items }) => <div className="gacha-details-pool" key={rarity}>
          <h4><Rarity n={rarityLevel(rarity)} /></h4>
          {items.length ? <div className="gacha-details-name-list">{[...items].sort((a, b) => a.name.localeCompare(b.name)).map((item) => <button type="button" key={item.name} onClick={() => openOperator(item, rarity)}>{item.name}</button>)}</div> : <p className="gacha-details-caption">{say('details.noOthers', { rarity })}</p>}
        </div>)}
      </section>
    </ModalDialog>
  );
}

function selectionStatus(say: Say, banner: BannerConfig, state: GachaState) {
  if (state.secondSelectionUsed) return say('selection.bothUsed');
  const remaining = (state.firstSelection ? 300 : 150) - state.pullCount;
  if (remaining > 0) return say('selection.pullsLeft', { count: remaining });
  const other = state.firstSelection && banner.sixStarFeatured.find(op => op.name !== state.firstSelection);
  return other ? say('selection.next', { operator: other.name }) : say('selection.either');
}

export default function GachaSimulator({ pools, banners: globalBanners, fallbackArtwork = {}, kernelLookup, releaseLookup, kernelExclusiveNames, howToObtainLookup, operatorSeriesMap, now }: Props) {
  const { server, schedule } = useRegionalTime();
  const say = useSiteText(GACHA_TEXT);
  // A banner's official name and key art in the reader's LANGUAGE, for a banner that is the same
  // on every server (lib/i18n/officialMaterial.ts): never a Standard, Kernel or Joint Operation
  // pool. The keys and links stay canonical when the server changes.
  const official = useOfficialMaterial();
  const shownBannerName = (b: HeadhuntingBanner) => official.banner(b.name)?.name ?? b.announcedBannerName ?? bannerDisplayName(b.name);
  const banners = useMemo(() => regionalBanners(globalBanners, schedule, server)
    .map(banner => simulatorLineup(banner, howToObtainLookup)), [globalBanners, schedule, server, howToObtainLookup]);
  const inputs = useMemo(() => serverPoolInputs(banners, server, schedule, releaseLookup, howToObtainLookup, operatorSeriesMap),
    [banners, server, schedule, releaseLookup, howToObtainLookup, operatorSeriesMap]);
  const router = useRouter();
  const contentUrl = useContentUrl();
  // What is live or upcoming is judged on the reader's clock, not the server's: the
  // first render uses the request's `now`, so it matches the markup, and the reader's
  // clock takes over after mount (a tab left open follows a banner's end, too).
  const clock = useReaderClock(now, { tickMs: 60_000, onFocus: true });
  // A direct link can explain a missing local date. Ordinary lists contain
  // only that server's documented history, ordered by its own opening times.
  const linkedName = typeof router.query.banner === 'string' ? router.query.banner : undefined;
  const listedBanners = useMemo(() => server === 'en' ? banners : banners
    .filter(b => b.global_window || (linkedName && (b.name === linkedName || b.aliases?.includes(linkedName))))
    .sort((a, b) => (parseBannerDate(b)?.getTime() ?? 0) - (parseBannerDate(a)?.getTime() ?? 0)),
  [banners, server, linkedName]);
  const bannersByCategory = useMemo(() => groupSimulatorBanners(listedBanners, clock), [listedBanners, clock]);

  const [category, setCategory] = useState<DisplayCategory>('upcoming');
  const categoryBanners = bannersByCategory[category];
  // Searching never changes the active pool. Only choosing a match starts another session.
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const names = useOfficialRecordNames();
  const matches = useMemo(() => {
    const labels = new Map<string, string>();
    if (!term) return { results: categoryBanners, labels };
    const byName: HeadhuntingBanner[] = [];
    const byFeature: HeadhuntingBanner[] = [];
    const byPool: HeadhuntingBanner[] = [];
    const includes = (label: string) => label.toLowerCase().includes(term);
    for (const candidate of listedBanners) {
      const title = official.banner(candidate.name)?.name ?? candidate.announcedBannerName ?? bannerDisplayName(candidate.name);
      if ([title, candidate.name, ...(candidate.aliases ?? [])].some(includes)) {
        labels.set(candidate.name, title);
        byName.push(candidate);
        continue;
      }
      if (isLineupPending(candidate)) continue;
      const { featured, returning } = getBannerLineup(candidate);
      const operator = [...featured, ...returning].find(({ name }) => includes(name) || includes(names.operatorName(name)));
      if (!operator) continue;
      labels.set(candidate.name, names.operatorName(operator.name) + ' · ' + title);
      const pool = candidate.six_stars.length > 4 || ['celebration', 'orienteering', 'kernelLocating', 'stronghold'].includes(getMechanicType(candidate));
      if (pool || returning.includes(operator)) byPool.push(candidate);
      else byFeature.push(candidate);
    }
    return { results: [...byName, ...byFeature, ...byPool], labels };
  }, [term, categoryBanners, listedBanners, official, names]);
  const { results } = matches;
  const bannerWindow = useVirtualRows(results.length, bannerRowLayout, { columns: 1, rowStride: BANNER_ROW_STRIDE }, 2);
  const [selectedBannerName, setSelectedBannerName] = useState<string>(categoryBanners[0]?.name || '');
  const [showDetails, setShowDetails] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showSparkStore, setShowSparkStore] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [guidePhase, setGuidePhase] = useState<'question' | 'basics' | 'banner'>('question');
  const [guidePageIndex, setGuidePageIndex] = useState(0);
  const selectedBanner = categoryBanners.find((b) => b.name === selectedBannerName) || categoryBanners[0];
  const selectedDates = selectedBanner && <span className="gacha-banner-date"><BannerDates banner={selectedBanner} /></span>;
  const notice = selectedBanner && server !== 'en' ? bannerNotice(schedule?.banners?.[selectedBanner.name]) : undefined;
  const selectedArt = selectedBanner && (server === 'en' ? official.banner(selectedBanner.name)?.art ?? selectedBanner.banner_image : selectedBanner.banner_image);
  // Compose a preview from this client's operators. The exported EN artwork
  // can include different operators, shop flags and elite levels.
  function preview(b: HeadhuntingBanner): BannerArtworkOperator[] | undefined {
    if (isLineupPending(b)) return;
    if (server === 'en') return fallbackArtwork[b.name];
    const { featured } = getBannerLineup(b);
    if (!featured.length || b.six_stars.length > 4 || featured.length > 8) return;
    return featured.map(({ name, rarity }) => {
      const group = rarity === 6 ? pools.six : rarity === 5 ? pools.five : pools.four;
      return { name, rarity, art: group.find(op => op.name === name)?.icon ?? null, elite: null, shop: false };
    });
  }
  const selectedFallback = selectedBanner && !selectedArt && preview(selectedBanner);
  const bannerArtworkView = !selectedBanner ? null : selectedArt ? (
    <a key={selectedBanner.name} className="gacha-banner-art-link lift" href={contentUrl(selectedArt)} target="_blank" rel="noreferrer"
      aria-label={say('banners.openArt', { banner: shownBannerName(selectedBanner) })}>
      <Image src={selectedArt} alt={shownBannerName(selectedBanner)} width={1600} height={900}
        className="gacha-banner-main-image" priority />
    </a>
  ) : selectedFallback ? (
    <BannerArtworkFallback operators={selectedFallback} kernel={selectedBanner.pull_type === 'kernel'} />
  ) : null;
  const selectedIndex = categoryBanners.indexOf(selectedBanner);
  const revealBanner = bannerWindow.revealIndex;
  useLayoutEffect(() => {
    if (term || selectedIndex < 0) return;
    const list = bannerWindow.scrollerRef.current;
    // The phone list shows a single full card. Aim at the chosen row rather than the previous one.
    if (list && list.clientHeight < 2 * bannerRowLayout(list).rowStride) {
      list.scrollTop = selectedIndex * bannerRowLayout(list).rowStride;
    } else revealBanner(selectedIndex);
  }, [term, selectedIndex, revealBanner, bannerWindow.scrollerRef]);
  const visibleBanners = results.slice(bannerWindow.firstIndex, bannerWindow.lastIndex);
  /* A banner's featured 6★ as the list names it, each marked when the banner is a rerun. */
  const featuredNames = (b: HeadhuntingBanner) => {
    const { names, rerun } = getDisplayFeaturedSixStarsWithRerun(b, inputs.releaseLookup);
    return rerun ? names.map(operator => say('banners.rerun', { operator })) : names;
  };

  const [state, setState] = useState<GachaState>(createInitialState());
  const [lastPulls, setLastPulls] = useState<PulledItem[]>([]);
  /* Reset at the bottom of the page emptied Latest pull and the history and moved
     everything 341px down the screen. Latest pull now stays mounted (ten empty tiles
     before the first pull) and the history header stays mounted, so the page keeps
     most of its height; this floor holds the reader through whatever is left, such as
     an open history list emptying. Per banner. */
  const pullFloor = useHeightFloor(selectedBanner?.name);
  // The Featured panel's chip row, measured after every render that shows one. A banner
  // whose lineup is still to be confirmed shows a one-line note in its place, and the note
  // holds the height of the row it replaced, so choosing that banner never shortens the page
  // under the reader (Anti-Page Jump: 171px on desktop, more on a phone, for Standard Pool
  // #176). Nothing is held on the first render, which the server's HTML must match.
  const featuredRowRef = useRef<HTMLDivElement>(null);
  const featuredRowHeight = useRef(0);
  useLayoutEffect(() => {
    if (featuredRowRef.current) featuredRowHeight.current = featuredRowRef.current.offsetHeight;
  });
  const [previewedPull, setPreviewedPull] = useState<PreviewItem | null>(null);
  /* One function for the dialog's life: its effect re-subscribes on a new onClose, and the page
     re-renders every minute (the clock), which moved focus to Close while a pull was open. */
  const announcedPreview = selectedBanner?.announcedOperators?.find(op => !op.existing && op.name === previewedPull?.name);
  const closePreview = useCallback(() => setPreviewedPull(null), []);

  const [orienteeringSelected, setOrienteeringSelected] = useState<GachaItem[]>([]);
  const [orienteeringFiveSelected, setOrienteeringFiveSelected] = useState<GachaItem[]>([]);
  const [orienteeringConfirmed, setOrienteeringConfirmed] = useState(false);
  const [missingSixStars, setMissingSixStars] = useState<Set<string>>(new Set());
  const [celebrationConfirmed, setCelebrationConfirmed] = useState(false);
  const [kernelLocatingSixSelected, setKernelLocatingSixSelected] = useState<GachaItem[]>([]);
  const [kernelLocatingFiveSelected, setKernelLocatingFiveSelected] = useState<GachaItem[]>([]);
  const [kernelLocatingConfirmed, setKernelLocatingConfirmed] = useState(false);

  const isKernelLocating = selectedBanner && !isLineupPending(selectedBanner) ? getMechanicType(selectedBanner) === 'kernelLocating' : false;
  const kernelLocatingSixCandidates: GachaItem[] = useMemo(() => {
    if (!isKernelLocating || !selectedBanner) return [];
    return selectedBanner.six_stars.map((name) => pools.six.find((i) => i.name === name) || { name, icon: null });
  }, [isKernelLocating, selectedBanner, pools.six]);
  const kernelLocatingFiveCandidates: GachaItem[] = useMemo(() => {
    if (!isKernelLocating || !selectedBanner) return [];
    return selectedBanner.five_stars.map((name) => pools.five.find((i) => i.name === name) || { name, icon: null });
  }, [isKernelLocating, selectedBanner, pools.five]);

  function toggleKernelLocatingSix(item: GachaItem) {
    setKernelLocatingSixSelected((current) => {
      if (current.some((c) => c.name === item.name)) return current.filter((c) => c.name !== item.name);
      if (current.length >= 2) return current;
      return [...current, item];
    });
  }
  function toggleKernelLocatingFive(item: GachaItem) {
    setKernelLocatingFiveSelected((current) => {
      if (current.some((c) => c.name === item.name)) return current.filter((c) => c.name !== item.name);
      if (current.length >= 3) return current;
      return [...current, item];
    });
  }

  const isCelebration = selectedBanner && !isLineupPending(selectedBanner) ? getMechanicType(selectedBanner) === 'celebration' : false;

  const isOrienteering = selectedBanner && !isLineupPending(selectedBanner) ? getMechanicType(selectedBanner) === 'orienteering' : false;
  const orienteeringCandidates: GachaItem[] = useMemo(() => {
    if (!isOrienteering || !selectedBanner) return [];
    return selectedBanner.six_stars.map((name) => {
      const found = pools.six.find((i) => i.name === name);
      return found || { name, icon: null };
    });
  }, [isOrienteering, selectedBanner, pools.six]);
  const orienteeringFiveCandidates: GachaItem[] = useMemo(() => {
    if (!isOrienteering || !selectedBanner) return [];
    return selectedBanner.five_stars.map((name) => {
      const found = pools.five.find((i) => i.name === name);
      return found || { name, icon: null };
    });
  }, [isOrienteering, selectedBanner, pools.five]);

  function chooseBanner(item: HeadhuntingBanner) {
    if (!categoryBanners.includes(item)) {
      setCategory(bannersByCategory.upcoming.includes(item) ? 'upcoming' : displayCategory(item));
    }
    setQuery('');
    changeBanner(item.name);
  }

  function stepBanner(delta: number) {
    const count = categoryBanners.length;
    if (count > 1) chooseBanner(categoryBanners[(selectedIndex + delta + count) % count]);
  }

  function changeCategory(next: DisplayCategory) {
    setQuery('');
    setShowDetails(false);
    bannerWindow.scrollerRef.current?.scrollTo({ top: 0 });
    setCategory(next);
    const firstInCategory = bannersByCategory[next][0];
    setSelectedBannerName(firstInCategory?.name || '');
    setState(createInitialState());
    setLastPulls([]);
    setOrienteeringSelected([]);
    setOrienteeringFiveSelected([]);
    setOrienteeringConfirmed(false);
    setMissingSixStars(new Set());
    setCelebrationConfirmed(false);
    setKernelLocatingSixSelected([]);
    setKernelLocatingFiveSelected([]);
    setKernelLocatingConfirmed(false);
  }

  function changeBanner(name: string) {
    setShowDetails(false);
    setSelectedBannerName(name);
    setState(createInitialState());
    setLastPulls([]);
    setOrienteeringSelected([]);
    setOrienteeringFiveSelected([]);
    setOrienteeringConfirmed(false);
    setMissingSixStars(new Set());
    setCelebrationConfirmed(false);
    setKernelLocatingSixSelected([]);
    setKernelLocatingFiveSelected([]);
    setKernelLocatingConfirmed(false);
  }

  // Choices, pulls and history belong to one client pool, even when two
  // servers share its canonical URL.
  const previousServer = useRef(server);
  useEffect(() => {
    if (server === previousServer.current) return;
    previousServer.current = server;
    changeBanner(selectedBanner?.name ?? '');
    setShowHistory(false);
    setShowSparkStore(false);
    setPreviewedPull(null);
  }, [server, selectedBanner?.name]);

  // Resolve old names and historical links into the banner's current navigation group.
  useEffect(() => {
    if (!router.isReady || typeof router.query.banner !== 'string') return;
    const target = banners.find(b => b.name === router.query.banner || b.aliases?.includes(router.query.banner as string));
    if (!target) return;
    setCategory(bannersByCategory.upcoming.includes(target) ? 'upcoming' : displayCategory(target));
    changeBanner(target.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.banner, banners]);

  function toggleMissingSixStar(name: string) {
    setMissingSixStars((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function confirmCelebrationSelection() {
    setCelebrationConfirmed(true);
    setState(createInitialState());
    setLastPulls([]);
  }

  function changeCelebrationSelection() {
    setCelebrationConfirmed(false);
  }

  function toggleOrienteeringPick(item: GachaItem) {
    setOrienteeringSelected((current) => {
      if (current.some((c) => c.name === item.name)) {
        return current.filter((c) => c.name !== item.name);
      }
      if (current.length >= 3) return current;
      return [...current, item];
    });
  }

  function toggleOrienteeringFivePick(item: GachaItem) {
    setOrienteeringFiveSelected((current) => {
      if (current.some((c) => c.name === item.name)) {
        return current.filter((c) => c.name !== item.name);
      }
      if (current.length >= 3) return current;
      return [...current, item];
    });
  }

  // Keep the roster stable while the reader chooses. Kernel celebrations
  // derive their candidates from the banner dates, not a list of rate-ups.
  const withEligibility = useMemo(() => selectedBanner && getMechanicType(selectedBanner) !== 'unsupported'
    ? simulatorBannerConfig(selectedBanner, pools, [], kernelLookup, inputs.releaseLookup, new Set(kernelExclusiveNames), inputs.howToObtainLookup, inputs.operatorSeriesMap)
    : null, [selectedBanner, pools, kernelLookup, inputs, kernelExclusiveNames]);
  const hasObtainedAnyCelebrationSix = isCelebration && withEligibility?.sixStarFeatured.some(op => state.obtainedCounts[op.name]);
  const banner: BannerConfig | null = useMemo(() => {
    if (!withEligibility) return null;
    if (isCelebration && missingSixStars.size && !hasObtainedAnyCelebrationSix) {
      return celebrationSelection(withEligibility, name => missingSixStars.has(name));
    }
    if (isOrienteering && orienteeringConfirmed && orienteeringSelected.length === 3 && orienteeringFiveSelected.length === 3) {
      return selectedBannerConfig(withEligibility, orienteeringSelected, orienteeringFiveSelected);
    }
    if (isKernelLocating && kernelLocatingConfirmed && kernelLocatingSixSelected.length === 2 && kernelLocatingFiveSelected.length === 3) {
      return selectedBannerConfig(withEligibility, kernelLocatingSixSelected, kernelLocatingFiveSelected);
    }
    return withEligibility;
  }, [
    withEligibility,
    isCelebration,
    missingSixStars,
    hasObtainedAnyCelebrationSix,
    isOrienteering,
    orienteeringConfirmed,
    orienteeringSelected,
    orienteeringFiveSelected,
    isKernelLocating,
    kernelLocatingConfirmed,
    kernelLocatingSixSelected,
    kernelLocatingFiveSelected,
  ]);

  // A banner with its own tutorial asks whether the reader knows the basics first; one
  // without goes straight to the Basics, which then end on Done.
  const openGuide = () => {
    setShowGuide(true);
    setGuidePhase(bannerTutorialPages(banner) ? 'question' : 'basics');
    setGuidePageIndex(0);
  };

  const sixStarOdds = useMemo(() => {
    if (!banner) return [];
    const pool = sixStarWeightedPool(banner);
    const total = pool.reduce((sum, p) => sum + p.weight, 0) || 1;
    return pool.map((p) => ({ item: p.item, weight: p.weight / total }));
  }, [banner]);

  const fiveStarOdds = useMemo(() => {
    if (!banner) return [];
    const pool = fiveStarWeightedPool(banner);
    const total = pool.reduce((sum, p) => sum + p.weight, 0) || 1;
    return pool.map((p) => ({ item: p.item, weight: p.weight / total }));
  }, [banner]);

  const otherAvailableSixStars = useMemo(
    () => (banner ? visibleOtherSixStars(banner, howToObtainLookup, state.obtainedCounts) : []),
    [banner, howToObtainLookup, state.obtainedCounts],
  );

  const stats = useMemo(() => {
    const counts = { 6: 0, 5: 0, 4: 0, 3: 0 };
    state.history.forEach((item) => {
      counts[item.rarity] += 1;
    });
    return counts;
  }, [state.history]);

  // A pending lineup (Standard Pool #176 on the day it opened) or a banner no 6★ can
  // drop from: the controls stay where they are, disabled, and the Featured
  // Operators panel says why. See simulatorPullable.
  const pullable = !!banner && !!selectedBanner && simulatorPullable(selectedBanner, banner);
  const unpullableReason = !banner || !selectedBanner || pullable ? undefined
    : isLineupPending(selectedBanner) ? lineupNote(say, selectedBanner) : say('banners.noSixStars');

  function pull(count: number) {
    if (!banner || !pullable) return;
    const result = doPulls(banner, state, count);
    setState(result.state);
    setLastPulls(result.items);
  }

  /** The pulls so far as CSV, for the reader's own charts (lib/gacha/historyCsv.ts). */
  function exportHistory() {
    if (!selectedBanner || state.history.length === 0) return;
    downloadBlob(new Blob([pullHistoryCsv(state.history, { name: selectedBanner.name, type: getMechanicType(selectedBanner) })], { type: 'text/csv;charset=utf-8' }), historyCsvFilename(selectedBanner.name));
  }

  function reset() {
    setState(createInitialState());
    setLastPulls([]);
  }

  return (
    <>
      <PageMeta title={say('page.title')} description={say('page.description')} path="/gacha" />

      <PageHeader slim eyebrow={say('page.eyebrow')} title={say('page.title')} />

      <main className="gacha-main">
        <div className="gacha-category-row" role="group" aria-label={say('category.label')}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className="filter-chip"
              onClick={() => changeCategory(cat)}
              disabled={bannersByCategory[cat].length === 0}
              aria-pressed={cat === category}
            >
              {say(`category.${cat}`)}
            </button>
          ))}
        </div>
        <div className="gacha-layout">
          <div className="gacha-browser">
            <div className="gacha-search-row">
              <StyledSelect
                label={say('category.label')}
                className="gacha-category-mobile"
                value={category}
                onChange={(value) => changeCategory(value as DisplayCategory)}
                options={CATEGORIES.map((cat) => ({ value: cat, label: say(`category.${cat}`), disabled: bannersByCategory[cat].length === 0 }))}
              />
              <input type="search" value={query} aria-label={say('banners.search')} placeholder={say('banners.search')}
                onChange={event => {
                  setQuery(event.target.value);
                  bannerWindow.scrollerRef.current?.scrollTo({ top: 0 });
                }} />
            </div>
            <div className="gacha-step">
              <button type="button" className="ghost btn-icon" aria-label={say('banners.previous')} disabled={categoryBanners.length < 2}
                onClick={() => stepBanner(-1)}>‹</button>
              <span className="gacha-step-status" id="gacha-switch-note">{say('banners.switch')}</span>
              <button type="button" className="ghost btn-icon" aria-label={say('banners.next')} disabled={categoryBanners.length < 2}
                onClick={() => stepBanner(1)}>›</button>
            </div>
            <div className="gacha-banner-sidebar" ref={bannerWindow.scrollerRef} role="region" aria-label={say('banners.label')} aria-describedby="gacha-switch-note" tabIndex={0}>
              {results.length === 0 ? (
                <p className="hint">{say(term ? 'banners.noMatches' : 'banners.none')}</p>
              ) : (
                <>
                  <div className="gacha-banner-sidebar-spacer" style={{ height: bannerWindow.before }} aria-hidden="true" />
                  {visibleBanners.map((b) => {
                    const isCurrentlyActive = (!!term || category === 'upcoming') && isBannerLive(b, clock);
                    const art = server === 'en' ? official.banner(b.name)?.art ?? b.banner_image : b.banner_image;
                    const fallback = !art && preview(b);
                    return (
                      <button
                        key={b.name}
                        type="button"
                        className={`gacha-banner-sidebar-item${b.name === selectedBanner?.name ? ' active' : ''}`}
                        onClick={() => chooseBanner(b)}
                        aria-pressed={b.name === selectedBanner?.name}
                        title={shownBannerName(b)}
                      >
                        {art
                          ? <Image src={art} alt="" fill sizes="260px" className="gacha-banner-sidebar-bg" />
                          : fallback && <BannerArtworkThumbnail operators={fallback} />}
                        {isCurrentlyActive && <span className="badge-live gacha-banner-sidebar-live-badge">{say('banners.live')}</span>}
                        <span className="gacha-banner-sidebar-text">
                          <span className="gacha-banner-sidebar-name">{matches.labels.get(b.name) || featuredNames(b).join(' / ') || shownBannerName(b)}</span>
                          <span className="gacha-banner-sidebar-date"><BannerDates banner={b} /></span>
                        </span>
                      </button>
                    );
                  })}
                  <div className="gacha-banner-sidebar-spacer" style={{ height: bannerWindow.after }} aria-hidden="true" />
                </>
              )}
            </div>
          </div>

          <div className="gacha-main-col">
            {selectedBanner && getMechanicType(selectedBanner) === 'unsupported' ? (
              <section className="op-section">
                <h2 lang={official.banner(selectedBanner.name)?.name ? official.lang : undefined}>{shownBannerName(selectedBanner)} {selectedDates}</h2>
                {bannerArtworkView}
                <p className="hint">
                  {say('banners.unclassified')}
                </p>
                {isLineupPending(selectedBanner) && <p className="hint">{lineupNote(say, selectedBanner)}</p>}
                <div className="gacha-featured-row" style={{ marginTop: 12 }}>
                  {selectedBanner.six_stars.map((name) => {
                    const found = pools.six.find((i) => i.name === name);
                    return <FeaturedChip key={name} item={found || { name, icon: null }} rarity={6} onSelect={setPreviewedPull} />;
                  })}
                  {selectedBanner.five_stars.map((name) => {
                    const found = pools.five.find((i) => i.name === name);
                    return <FeaturedChip key={name} item={found || { name, icon: null }} rarity={5} onSelect={setPreviewedPull} />;
                  })}
                </div>
              </section>
            ) : !selectedBanner || !banner ? (
              <section className="op-section">
                <p className="hint">{say('banners.noData')}</p>
              </section>
            ) : (
              <>
                {!((isOrienteering && !orienteeringConfirmed) || (isKernelLocating && !kernelLocatingConfirmed)) && (
                  <section className="op-section gacha-featured-section">
                    <h2 aria-live="polite">
                      {(selectedBanner && official.banner(selectedBanner.name)?.name) ?? (server === 'en' ? banner.label : bannerDisplayName(banner.label))} {selectedDates}
                    </h2>
                    {server === 'en' && !selectedBanner.global_date && selectedBanner.cn_date && !selectedBanner.globalForecastWithdrawn && <p className="hint">{say('banners.unannounced')}</p>}
                    {bannerArtworkView ?? (
                      <div className="gacha-banner-main-image gacha-banner-main-placeholder art-placeholder">{say('banners.noArt')}</div>
                    )}
                    <div className="gacha-banner-actions">
                      {notice && <a className="ghost btn-sm gacha-banner-action" href={notice} target="_blank" rel="noreferrer">{say('banners.notice', { server: server.toUpperCase() })} ↗</a>}
                      {!isLineupPending(selectedBanner) && <button type="button" className="ghost btn-sm gacha-banner-action" onClick={() => setShowDetails(true)}>{say('banners.details')}</button>}
                      <button type="button" className="ghost btn-sm gacha-banner-action" onClick={openGuide}>{say('banners.howItWorks')}</button>
                      {banner.type === 'limited' && !isLineupPending(selectedBanner) && <button type="button" className="gacha-spark-store-btn" onClick={() => setShowSparkStore(true)}>{say('banners.sparkStore')}</button>}
                    </div>
                  </section>
                )}

                {isCelebration && !celebrationConfirmed && (
                  <section className="op-section">
                    <h2>{say('choose.celebration', { banner: server === 'en' ? banner.label : bannerDisplayName(banner.label) })}</h2>
                    <p className="hint" style={{ marginBottom: 12 }}>
                      {say('choose.celebrationHint')}
                    </p>
                    <div className="gacha-owned-grid">
                      {withEligibility?.sixStarFeatured.map(({ name, icon }) => {
                        const missing = missingSixStars.has(name);
                        return (
                          <button
                            key={name}
                            type="button"
                            className={`gacha-owned-card${missing ? ' owned' : ''}`}
                            aria-pressed={missing}
                            onClick={() => toggleMissingSixStar(name)}
                          >
                            {icon ? (
                              <Image src={icon} alt="" width={44} height={44} />
                            ) : (
                              <div className="gacha-pull-icon-placeholder">6★</div>
                            )}
                            <span>{name}</span>
                            {missing && <span className="gacha-owned-tag">{say('choose.missing')}</span>}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="primary"
                      style={{ marginTop: 14 }}
                      onClick={confirmCelebrationSelection}
                    >
                      {say('choose.confirm')}
                    </button>
                  </section>
                )}

                {isCelebration && celebrationConfirmed && (
                  <section className="op-section">
                    <button type="button" className="ghost" onClick={changeCelebrationSelection}>
                      {say('choose.change')}
                    </button>
                  </section>
                )}

                <div className="gacha-content-group">
                {(isOrienteering && !orienteeringConfirmed && !isLineupPending(selectedBanner!)) || (isCelebration && !celebrationConfirmed) || (isKernelLocating && !kernelLocatingConfirmed) ? (
                  isOrienteering ? (
                  <section className="op-section">
                    <div className="gacha-info-toggle-row">
                      <h2 style={{ margin: 0 }}>{say('choose.orienteering', { banner: server === 'en' ? banner.label : bannerDisplayName(banner.label) })} {selectedDates}</h2>
                      <button
                        type="button"
                        className="ghost gacha-other-toggle"
                        onClick={openGuide}
                      >
                        {say('banners.howItWorks')}
                      </button>
                    </div>
                    <p className="hint" style={{ marginBottom: 12 }}>
                      {say('choose.orienteeringHint')}
                    </p>
                    <h3 style={{ marginBottom: 8 }}>{say('choose.sixCandidates', { picked: orienteeringSelected.length, total: 3 })}</h3>
                    <div className="orienteering-pick-grid">
                      {orienteeringCandidates.map((item) => {
                        const picked = orienteeringSelected.some((s) => s.name === item.name);
                        return (
                          <button
                            key={item.name}
                            type="button"
                            className={`orienteering-pick-card${picked ? ' picked' : ''}`}
                            onClick={() => toggleOrienteeringPick(item)}
                          >
                            {item.icon ? (
                              <Image src={item.icon} alt={item.name} width={48} height={48} />
                            ) : (
                              <div className="gacha-pull-icon-placeholder">6★</div>
                            )}
                            <span>{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <h3 style={{ marginTop: 16, marginBottom: 8 }}>{say('choose.fiveCandidates', { picked: orienteeringFiveSelected.length, total: 3 })}</h3>
                    <div className="orienteering-pick-grid">
                      {orienteeringFiveCandidates.map((item) => {
                        const picked = orienteeringFiveSelected.some((s) => s.name === item.name);
                        return (
                          <button
                            key={item.name}
                            type="button"
                            className={`orienteering-pick-card${picked ? ' picked' : ''}`}
                            onClick={() => toggleOrienteeringFivePick(item)}
                          >
                            {item.icon ? (
                              <Image src={item.icon} alt={item.name} width={48} height={48} />
                            ) : (
                              <div className="gacha-pull-icon-placeholder">5★</div>
                            )}
                            <span>{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="submit-row" style={{ marginTop: 14 }}>
                      <span className="rated-count">
                        {say('choose.picked', { six: orienteeringSelected.length, sixTotal: 3, five: orienteeringFiveSelected.length, fiveTotal: 3 })}
                      </span>
                      <div className="submit-row-actions">
                        <button
                          type="button"
                          className="primary"
                          disabled={orienteeringSelected.length !== 3 || orienteeringFiveSelected.length !== 3}
                          onClick={() => setOrienteeringConfirmed(true)}
                        >
                          {say('choose.confirm')}
                        </button>
                      </div>
                    </div>
                  </section>
                ) : isKernelLocating && !kernelLocatingConfirmed ? (
                  <section className="op-section">
                    <div className="gacha-info-toggle-row">
                      <h2 style={{ margin: 0 }}>{say('choose.kernelLocating', { banner: server === 'en' ? banner.label : bannerDisplayName(banner.label) })} {selectedDates}</h2>
                      <button
                        type="button"
                        className="ghost gacha-other-toggle"
                        onClick={openGuide}
                      >
                        {say('banners.howItWorks')}
                      </button>
                    </div>
                    <p className="hint" style={{ marginBottom: 12 }}>
                      {say('choose.kernelLocatingHint')}
                    </p>
                    <h3 style={{ marginBottom: 8 }}>{say('choose.sixCandidates', { picked: kernelLocatingSixSelected.length, total: 2 })}</h3>
                    <div className="orienteering-pick-grid">
                      {kernelLocatingSixCandidates.map((item) => {
                        const picked = kernelLocatingSixSelected.some((s) => s.name === item.name);
                        return (
                          <button
                            key={item.name}
                            type="button"
                            className={`orienteering-pick-card${picked ? ' picked' : ''}`}
                            onClick={() => toggleKernelLocatingSix(item)}
                          >
                            {item.icon ? (
                              <Image src={item.icon} alt={item.name} width={48} height={48} />
                            ) : (
                              <div className="gacha-pull-icon-placeholder">6★</div>
                            )}
                            <span>{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <h3 style={{ marginTop: 16, marginBottom: 8 }}>{say('choose.fiveCandidates', { picked: kernelLocatingFiveSelected.length, total: 3 })}</h3>
                    <div className="orienteering-pick-grid">
                      {kernelLocatingFiveCandidates.map((item) => {
                        const picked = kernelLocatingFiveSelected.some((s) => s.name === item.name);
                        return (
                          <button
                            key={item.name}
                            type="button"
                            className={`orienteering-pick-card${picked ? ' picked' : ''}`}
                            onClick={() => toggleKernelLocatingFive(item)}
                          >
                            {item.icon ? (
                              <Image src={item.icon} alt={item.name} width={48} height={48} />
                            ) : (
                              <div className="gacha-pull-icon-placeholder">5★</div>
                            )}
                            <span>{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="submit-row" style={{ marginTop: 14 }}>
                      <span className="rated-count">
                        {say('choose.picked', { six: kernelLocatingSixSelected.length, sixTotal: 2, five: kernelLocatingFiveSelected.length, fiveTotal: 3 })}
                      </span>
                      <div className="submit-row-actions">
                        <button
                          type="button"
                          className="primary"
                          disabled={kernelLocatingSixSelected.length !== 2 || kernelLocatingFiveSelected.length !== 3}
                          onClick={() => setKernelLocatingConfirmed(true)}
                        >
                          {say('choose.confirm')}
                        </button>
                      </div>
                    </div>
                  </section>
                  ) : null
                ) : (
                  <section className="op-section panel gacha-session section-rule">
                    <h2>{say('pull.session')}</h2>
                    <div className="gacha-pity-row">
                      <div className="gacha-pity-stat">
                        <span className="gacha-pity-label">{say('pity.total')}</span>
                        <span className={`gacha-pity-value${state.pullCount ? '' : ' is-muted'}`}>{state.pullCount}</span>
                      </div>
                      <div className="gacha-pity-stat">
                        <span className="gacha-pity-label">{say('pity.sinceSix')}</span>
                        <span className={`gacha-pity-value${state.softPitySince6 >= 50 ? ' is-warn' : state.softPitySince6 ? '' : ' is-muted'}`}>{state.softPitySince6}</span>
                      </div>
                      <div className="gacha-pity-stat">
                        <span className="gacha-pity-label">{say('pity.firstTen')}</span>
                        <span className={`gacha-pity-value${state.firstTenGuaranteeUsed || state.pullCount >= 10 ? ' is-muted' : ''}`}>
                          {state.firstTenGuaranteeUsed
                            ? say('pity.used')
                            : state.pullCount < 10
                            ? say('pity.left', { count: 10 - state.pullCount })
                            : say('pity.missed')}
                        </span>
                      </div>
                      {banner.sixStarGuarantee === 'selection' && banner.sixStarFeatured.length === 2 && (
                        <div className="gacha-pity-stat">
                          <span className="gacha-pity-label">{banner.type === 'kernel' ? say('pity.kernelSelection') : say('pity.standardSelection')}</span>
                          <span className={`gacha-pity-value${state.secondSelectionUsed ? ' is-muted' : state.pullCount >= (state.firstSelection ? 300 : 150) ? ' is-active' : ''}`}>{selectionStatus(say, banner, state)}</span>
                        </div>
                      )}
                      {banner.sixStarGuarantee === 'focused' && (
                        <div className="gacha-pity-stat">
                          <span className="gacha-pity-label">{say('pity.featured')}</span>
                          <span className={`gacha-pity-value${state.featuredGuaranteeUsed ? ' is-muted' : state.pullsSinceFeatured6Star >= 150 ? ' is-active' : ''}`}>
                            {state.featuredGuaranteeUsed
                              ? say('pity.used')
                              : state.pullsSinceFeatured6Star >= 150
                              ? say('pity.active')
                              : say('pity.left', { count: 150 - state.pullsSinceFeatured6Star })}
                          </span>
                        </div>
                      )}
                      {banner.sixStarGuarantee === 'limitedBonus' && (
                        <div className="gacha-pity-stat">
                          <span className="gacha-pity-label">{say('pity.limited')}</span>
                          <span className={`gacha-pity-value${state.limitedGuaranteeGranted ? ' is-active' : ''}`}>
                            {state.limitedGuaranteeGranted ? say('pity.granted') : say('pity.left', { count: Math.max(0, 300 - state.pullCount) })}
                          </span>
                        </div>
                      )}
                      {banner.type === 'crossover' && (
                        <div className="gacha-pity-stat">
                          <span className="gacha-pity-label">{say('pity.crossover')}</span>
                          <span className={`gacha-pity-value${banner.sixStarGuarantee === 'first120' && state.obtainedCounts[banner.sixStarFeatured[0]?.name] ? ' is-muted' : state.pullsSinceCrossover6Star >= 120 ? ' is-active' : ''}`}>
                            {banner.sixStarGuarantee === 'first120' && state.obtainedCounts[banner.sixStarFeatured[0]?.name] ? say('pity.used')
                              : state.pullsSinceCrossover6Star >= 120
                              ? say('pity.active')
                              : say('pity.left', { count: 120 - state.pullsSinceCrossover6Star })}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="gacha-stats-rates">
                      <div className="gacha-rarity-stats" aria-label={say('pull.rates')}>
                        {(() => {
                          const currentPullNumber = state.softPitySince6 + 1;
                          const current = ratesAtPull(currentPullNumber);
                          const decimals = currentPullNumber > 50 ? 2 : 0;
                          return ([
                            { rarity: 6, rate: current.six },
                            { rarity: 5, rate: current.five },
                            { rarity: 4, rate: current.four },
                            { rarity: 3, rate: current.three },
                          ] as const).map(({ rarity, rate }) => (
                            <div className="gacha-rarity-stat" key={rarity}>
                              <span className="gacha-rarity-label"><Rarity n={rarity} /> <small>({(rate * 100).toFixed(decimals)}%)</small></span>
                              <strong className="gacha-rarity-count">{stats[rarity]}</strong>
                            </div>
                          ));
                        })()}
                      </div>
                      <div className="gacha-pull-actions">
                        <button type="button" className="gacha-action gacha-action-reset" onClick={reset}>
                          {say('pull.reset')}
                        </button>
                        <button type="button" className="gacha-action gacha-action-single" onClick={() => pull(1)} aria-label={say('pull.one')} disabled={!pullable} title={unpullableReason}>
                          {say('pull.singleAction')}
                        </button>
                        <button type="button" className="gacha-action gacha-action-ten" onClick={() => pull(10)} aria-label={say('pull.ten')} disabled={!pullable} title={unpullableReason}>
                          {say('pull.tenAction')}
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                <div ref={pullFloor.ref} className="gacha-outcome">
                <section className="op-section">
                  <h2>{say('pull.latest')}</h2>
                  <div className="gacha-pull-grid">
                    {lastPulls.length > 0
                      // Keyed by the pull, so each press mounts the ten afresh and their reveal
                      // starts over from the first, however fast the presses come.
                      ? lastPulls.map((item, i) => <PullTile key={`${state.pullCount}-${i}`} item={item} onSelect={setPreviewedPull} className="lift" order={i} />)
                      : Array.from({ length: 10 }, (_, i) => <span key={i} className="gacha-pull-tile rarity-frame gacha-pull-tile-empty" aria-hidden="true" />)}
                  </div>
                  {lastPulls.length === 0 && <p className="visually-hidden">{say('pull.none')}</p>}
                </section>

                <section className="op-section">
                  <div className="gacha-history-head">
                    <button
                      type="button"
                      className="ghost gacha-history-toggle"
                      aria-expanded={showHistory && state.history.length > 0}
                      disabled={state.history.length === 0}
                      onClick={() => setShowHistory((v) => !v)}
                    >
                      <span className="gacha-history-arrow" aria-hidden="true">▸</span> {state.history.length > 0 ? say('history.titleCount', { count: state.history.length }) : say('history.title')}
                    </button>
                    {/* For the reader's own charts: one row per pull, a spreadsheet's columns. */}
                    <button type="button" className="ghost btn-sm" disabled={state.history.length === 0} onClick={exportHistory} title={say('history.exportTitle')}>
                      {say('history.export')}
                    </button>
                  </div>
                  {showHistory && state.history.length > 0 && (
                    <PullHistory history={state.history} onSelect={setPreviewedPull} />
                  )}
                </section>

                {/* A sibling of Latest pull, so the same heading level (it was an h3
                    beside an h2); its groups below are h3. */}
                <section className="op-section gacha-roster-section">
                    <div className="gacha-content-group">
                    <h2>{isCelebration ? say('details.availableSix') : say('roster.featured')}</h2>
                    {isLineupPending(selectedBanner) ? (
                      <div className="gacha-lineup-pending" style={featuredRowHeight.current ? { minHeight: featuredRowHeight.current } : undefined}>
                        <p className="hint">{lineupNote(say, selectedBanner)}</p>
                      </div>
                    ) : <div className="gacha-featured-row" ref={featuredRowRef}>
                      {(isOrienteering && orienteeringConfirmed ? orienteeringSelected : banner.sixStarFeatured).map((item) => {
                        const pct = sixStarOdds.find((o) => o.item?.name === item.name);
                        const isLimited = banner.type === 'limited' && howToObtainLookup[item.name]?.Limited === 'Yes';
                        return (
                          <FeaturedChip
                            key={item.name}
                            item={item}
                            rarity={6} onSelect={setPreviewedPull}
                            tags={isLimited ? ['limited'] : undefined}
                            percent={pct ? pct.weight * 100 : undefined}
                            count={state.obtainedCounts[item.name]}
                          />
                        );
                      })}
                      {banner.fiveStarFeatured.map((item) => {
                        const pct = fiveStarOdds.find((o) => o.item?.name === item.name);
                        return (
                          <FeaturedChip
                            key={item.name}
                            item={item}
                            rarity={5} onSelect={setPreviewedPull}
                            percent={pct ? pct.weight * 100 : undefined}
                            count={state.obtainedCounts[item.name]}
                          />
                        );
                      })}
                      {banner.fourStarFeatured?.map((item, _, featured) => (
                        <FeaturedChip key={item.name} item={item} rarity={4} onSelect={setPreviewedPull}
                          percent={100 * featuredFourShare(banner) / featured.length} count={state.obtainedCounts[item.name]} />
                      ))}
                    </div>}
                    {(banner.rateUpSixStars || []).length > 0 && <>
                      <h3 style={{ marginTop: 16, marginBottom: 4 }}>{say('roster.returning')}</h3>
                      <p className="hint">{say('lineup.returning')}</p>
                      <div className="gacha-featured-row">
                      {(banner.rateUpSixStars || []).map((item) => {
                        const pct = sixStarOdds.find((o) => o.item?.name === item.name);
                        const isLimited = howToObtainLookup[item.name]?.Limited === 'Yes';
                        return (
                          <FeaturedChip
                            key={item.name}
                            item={item}
                            rarity={6} onSelect={setPreviewedPull}
                            tags={isLimited ? ['limited'] : undefined}
                            percent={pct ? pct.weight * 100 : undefined}
                            count={state.obtainedCounts[item.name]}
                          />
                        );
                      })}
                      </div>
                    </>}
                    {otherAvailableSixStars.length > 0 && <>
                      <h3 style={{ marginTop: 16, marginBottom: 8 }}>{say('roster.other')}</h3>
                      <div className="gacha-featured-row">
                      {otherAvailableSixStars.map((item) => {
                        const pct = sixStarOdds.find((o) => o.item?.name === item.name);
                        const isLimited = howToObtainLookup[item.name]?.Limited === 'Yes';
                        return (
                          <FeaturedChip
                            key={item.name}
                            item={item}
                            rarity={6} onSelect={setPreviewedPull}
                            tags={banner.type === 'limited' && isLimited ? ['limited'] : undefined}
                            percent={pct ? pct.weight * 100 : undefined}
                            count={state.obtainedCounts[item.name]}
                          />
                        );
                      })}
                    </div>
                    </>}

                    </div>
                </section>

                {pullFloor.spacer}
                </div>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {showDetails && banner && <BannerDetails banner={banner} regional={server !== 'en'} dateLabel={<BannerDates banner={selectedBanner} />} onClose={() => setShowDetails(false)} onSelect={setPreviewedPull} previewOpen={!!previewedPull} />}
      {announcedPreview ? <AnnouncedOperatorPreview operator={announcedPreview} onClose={closePreview} /> : previewedPull && <OperatorPreviewModal key={previewedPull.name} item={previewedPull} onClose={closePreview} />}

      {showSparkStore && banner && (
        <ModalDialog className="gacha-spark-store-modal" ariaLabel={say('spark.title')} onClose={() => setShowSparkStore(false)}>
          <button type="button" className="back-btn" onClick={() => setShowSparkStore(false)}>
            {say('guide.back')}
          </button>
          <h2>{say('spark.title')}</h2>
          <p className="hint" style={{ marginBottom: 14 }}>
            {say('spark.hint')}
          </p>
          <div className="gacha-spark-store-grid">
            {[
              ...banner.sixStarFeatured,
              ...(banner.rateUpSixStars || []),
              ...banner.otherSixStarPool.filter((item) => howToObtainLookup[item.name]?.Limited === 'Yes'),
            ]
              .slice()
              .sort((a, b) => {
                const dateA = getReleaseDate(a.name, inputs.releaseLookup);
                const dateB = getReleaseDate(b.name, inputs.releaseLookup);
                if (!dateA && !dateB) return 0;
                if (!dateA) return 1; // no known date -- sort to the end
                if (!dateB) return -1;
                return dateB.getTime() - dateA.getTime(); // newest first
              })
              .map((item) => (
              <div key={item.name} className="gacha-spark-store-item">
                {item.icon ? (
                  <Image src={item.icon} alt={item.name} width={56} height={56} />
                ) : (
                  <div className="gacha-pull-icon-placeholder">6★</div>
                )}
                <span>{item.name}</span>
                <span className="gacha-spark-store-cost">{getSparkCost(item.name, parseBannerDate(selectedBanner), inputs.releaseLookup, inputs.operatorSeriesMap[item.name])}</span>
              </div>
            ))}
            {banner.fiveStarFeatured.map((item) => (
              <div key={item.name} className="gacha-spark-store-item">
                {item.icon ? (
                  <Image src={item.icon} alt={item.name} width={56} height={56} />
                ) : (
                  <div className="gacha-pull-icon-placeholder">5★</div>
                )}
                <span>{item.name}</span>
                <span className="gacha-spark-store-cost">75</span>
              </div>
            ))}
          </div>
        </ModalDialog>
      )}

      {showGuide && (
        <ModalDialog
          className="gacha-guide-modal"
          ariaLabel={say('guide.label')}
          onClose={() => {
            setShowGuide(false);
            setGuidePhase('question');
            setGuidePageIndex(0);
          }}
        >
          <button
            type="button"
            className="back-btn"
            onClick={() => {
              setShowGuide(false);
              setGuidePhase('question');
              setGuidePageIndex(0);
            }}
          >
            {say('guide.back')}
          </button>

          {guidePhase === 'question' && (
            <div className="gacha-tutorial-question">
              <p>{say('guide.question')}</p>
              <div className="gacha-tutorial-question-actions">
                <button
                  type="button"
                  className="gacha-tutorial-yes-btn"
                  onClick={() => {
                    setGuidePhase('banner');
                    setGuidePageIndex(0);
                  }}
                >
                  {say('guide.yes')}
                </button>
                <button
                  type="button"
                  className="gacha-tutorial-no-btn"
                  onClick={() => {
                    setGuidePhase('basics');
                    setGuidePageIndex(0);
                  }}
                >
                  {say('guide.no')}
                </button>
              </div>
            </div>
          )}

          {guidePhase !== 'question' && (() => {
            const bannerPages = bannerTutorialPages(banner);
            const pages = guidePhase === 'basics' || !bannerPages ? BASICS_PAGES : bannerPages;
            const { Visual } = pages[guidePageIndex];
            const isLastPage = guidePageIndex === pages.length - 1;
            // Continue into the banner's own pages only when it has some.
            const isLastBasicsPage = guidePhase === 'basics' && isLastPage && bannerPages !== null;
            return (
              <div className="gacha-tutorial-page">
                <div className="gacha-tutorial-visual">
                  <Visual />
                </div>
                <p className="gacha-tutorial-text">{say(pages[guidePageIndex].text, pages[guidePageIndex].params)}</p>
                <div className="gacha-tutorial-nav">
                  {/* Previous, not Back: a page of the guide, beside Next. "‹ Back" on the
                      site always leaves where you are (a sheet, a page). */}
                  <button type="button" className="ghost" disabled={guidePageIndex === 0} onClick={() => setGuidePageIndex((s) => s - 1)}>
                    {say('guide.previous')}
                  </button>
                  <span className="gacha-tutorial-progress">
                    {say(guidePhase === 'basics' ? 'guide.basicsProgress' : 'guide.bannerProgress', { page: guidePageIndex + 1, pages: pages.length })}
                  </span>
                  {isLastBasicsPage ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        setGuidePhase('banner');
                        setGuidePageIndex(0);
                      }}
                    >
                      {say('guide.continue')}
                    </button>
                  ) : isLastPage ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        setShowGuide(false);
                        setGuidePhase('question');
                        setGuidePageIndex(0);
                      }}
                    >
                      {say('guide.done')}
                    </button>
                  ) : (
                    <button type="button" className="primary" onClick={() => setGuidePageIndex((s) => s + 1)}>
                      {say('guide.next')}
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </ModalDialog>
      )}
    </>
  );
}

GachaSimulator.restorePageProps = restoreSimulatorPage;

export const getStaticProps = withPageTransport(withContentPage<Props>("/gacha", async () => {
  const { pools, banners, kernelLookup, releaseLookup, kernelExclusiveNames, howToObtainLookup, operatorSeriesMap } = bundledSimulatorCatalogue();
  // Trimmed for the client -- category and year are
  // confirmed unused both directly in this file and in every helper
  // function from realGachaBanners.ts this page relies on
  // (buildRealBannerConfig, getMechanicType, getDisplayFeaturedSixStars,
  // parseBannerDate/EndDate). Every other field is read by one of those,
  // and lineupSource by the page's own "lineup to be confirmed" note.
  const trimmedBanners: HeadhuntingBanner[] = banners.map((b) => ({
    name: b.name ?? '',
    ...(b.aliases?.length ? { aliases: b.aliases } : {}),
    category: '',
    cn_date: b.cn_date ?? null,
    global_date: b.global_date ?? null,
    global_date_estimated: b.global_date_estimated ?? false,
    ...(b.globalForecastWithdrawn ? { globalForecastWithdrawn: true } : {}),
    ...(b.globalScheduleStatus ? { globalScheduleStatus: b.globalScheduleStatus } : {}),
    ...(b.globalLineupPending ? { globalLineupPending: true } : {}),
    ...(b.schedule_anchor ? { schedule_anchor: b.schedule_anchor } : {}),
    ...(b.global_window ? { global_window: b.global_window } : {}),
    ...(b.cn_window ? { cn_window: b.cn_window } : {}),
    banner_image: b.banner_image ?? null,
    ...(b.lineupSource ? { lineupSource: b.lineupSource } : {}),
    ...(b.announcedBannerName && { announcedBannerName: b.announcedBannerName }),
    ...(b.announcedOperators && { announcedOperators: b.announcedOperators.filter(op => op.acquisition === 'featured') }),
    ...(b.announcedRates && { announcedRates: b.announcedRates }),
    ...(b.announcedLineup ? { announcedLineup: b.announcedLineup } : {}),
    six_stars: b.six_stars ?? [],
    rate_up_six_stars: b.rate_up_six_stars ?? [],
    five_stars: b.five_stars ?? [],
    four_stars: b.four_stars ?? [],
    pull_type: b.pull_type ?? 'unknown',
    year: 0,
    linked_event: b.linked_event ?? null,
  }));

  const fallbackArtwork = buildBannerArtwork(banners, getAllOperators(), readBannerShopRows());
  return { props: { pools, banners: trimmedBanners, sharedBannerWindows: true, fallbackArtwork, kernelLookup, releaseLookup, kernelExclusiveNames, howToObtainLookup, operatorSeriesMap } };
}, {
  finalize: async ({ sharedBannerWindows, ...props }) => {
    const banners = sharedBannerWindows ? props.banners : await withPublishedAnnouncements(await compatibleSimulatorBanners(props.banners, props));
    return withLightRegionalTable({
      ...props, banners,
      howToObtainLookup: simulatorObtainFlags(projectedObtainFlags(banners, props.releaseLookup, props.howToObtainLookup)),
      // Releases exported before lineup artwork still carry the featured operators.
      fallbackArtwork: props.fallbackArtwork ?? buildBannerArtwork(banners, getAllOperators(), readBannerShopRows()),
    });
  },
}), packSimulatorPage);
