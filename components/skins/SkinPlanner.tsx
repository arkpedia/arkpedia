import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useHeldPlace } from '@/lib/ui/useHeldPlace';
import SkinZoomOverlay from './SkinZoomOverlay';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import OwnedFilter, { countOwned } from '@/components/account/OwnedFilter';
import { useAccount, type OwnedFilter as Owned } from '@/lib/account/accountStore';
import { ContentImg } from '@/components/content/ContentImage';
import { skinIcon, skinPurchasePlan, type PlannedSkin } from '@/lib/pulls/skins';
import type { SkinCollection } from '@/lib/pulls/skinCollections';
import { sourcedTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';
import { useTimingQualifier } from '@/components/ui/useTimingQualifier';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { SKINS_TEXT } from './strings';
import { openSkinCollections } from '@/lib/pulls/currentPlan';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { acquisitionText } from '@/lib/skins/acquisitionText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialSkinText } from '@/lib/i18n/useOfficialSkinText';

type Text = SiteText<typeof SKINS_TEXT.messages>;

/** "CN-based estimate" and the like, or null for a confirmed Global shop. */
function collectionTiming(collection: SkinCollection, qualifier: (timing: ReleaseTiming) => string | null): string | null {
  return qualifier(collection.estimated ? collection.sourceRegion === 'cn' ? 'cn-estimate' : 'estimated'
    : sourcedTiming({ timingSource: collection.source }));
}
function collectionTimingLabel(collection: SkinCollection, qualifier: (timing: ReleaseTiming) => string | null): string {
  const label = collectionTiming(collection, qualifier);
  return label ? ` · ${label}` : '';
}

/*
 * The skin plan, by the event shops that sell each outfit (lib/pulls/skinCollections): every
 * shop open now or coming, soonest first, with its outfits to plan or unplan, and a summary of
 * what the plan costs by each shop's closing date. The Skin Planner page and the Pull
 * Planner's skin section are both this, on the one shared plan (lib/skins/skinPlan); the Pull
 * Planner adds its OP budget (`budget`).
 */

export interface SkinBudget {
  heldOP: number;
  extraOP: number;
  /** The OP the Pull Planner projects on a day. */
  forecastOP: (date: string) => number;
  extraField: ReactNode;
}

type ShopOrder = 'closing' | 'opening';
type ShopView = 'shops' | 'fashion' | 'undated';
const shopName = (name: string) => name.replace(/^\[[^\]]*\]\s*/, '');
/** The shop rotations record's labels (data/skin-shop-rotations.json), each with its message. */
const SHOP_LABELS: Record<string, `shop.${string}` & keyof typeof SKINS_TEXT.messages> = {
  'Main shop': 'shop.main', 'Outfit shop': 'shop.outfitShop', 'Early shop': 'shop.earlyShop', 'Later shop': 'shop.laterShop',
  'Early returns': 'shop.earlyReturns', 'Later returns': 'shop.laterReturns', 'New outfit': 'shop.newOutfit',
  'New outfits': 'shop.newOutfits', 'Returning outfit': 'shop.returningOutfit', 'Returning outfits': 'shop.returningOutfits',
};

/** "closes in 5 days", "closes today", "opens in 6 days": how long a shop has, from the
 *  shop's Global calendar day (YYYY-MM-DD, inclusive of the shop's last day). */
function shopCountdown(shop: { start: string; end: string }, today: string, t: Text): string {
  const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  if (today < shop.start) { const n = days(today, shop.start); return n === 1 ? t('planner.opensTomorrow') : t('planner.opensIn', { count: n }); }
  const n = days(today, shop.end);
  return n <= 0 ? t('planner.closesToday') : n === 1 ? t('planner.closesTomorrow') : t('planner.closesIn', { count: n });
}

/** An outfit's details in the artwork viewer, with the game's own words in the reader's
 *  language; mounted only while one is open, so only then is that text fetched. */
function PlannedSkinDetails({ skin, t }: { skin: PlannedSkin; t: Text }) {
  const names = useOfficialRecordNames();
  const text = useOfficialSkinText();
  const name = names.outfit(skin.skinId) ?? names.outfitByName(skin.operator, skin.name);
  const operator = names.operator(skin.operator);
  const series = text.series(skin.series);
  const how = acquisitionText(skin.howToObtain ?? null, names);
  const description = skin.description ? text.description(skin.skinId) : null;
  return <div>
    <h2 lang={name ? names.lang : undefined}>{name ?? skin.name}</h2>
    <p><span lang={operator ? names.lang : undefined}>{operator ?? skin.operator}</span> · <span lang={series ? text.lang : undefined}>{series ?? skin.series}</span> · {t('planner.op', { op: skin.op })}</p>
    {skin.illustrator && <p>{t('planner.illustrator', { name: skin.illustrator })}</p>}
    {skin.description && <p lang={description ? text.lang : undefined}>{description ?? skin.description}</p>}
    {how && <p>{how}</p>}
  </div>;
}

/** Originite Prime, as the game draws it, beside an amount that says "OP" in words. */
function OpAmount({ op, size, className }: { op: number; size: number; className?: string }) {
  const t = useSiteText(SKINS_TEXT);
  return <span className={`skin-plan-op${className ? ` ${className}` : ''}`}><ContentImg src="/material-icons/Originite%20Prime.webp" alt="" width={size} height={size} />{t('planner.op', { op })}</span>;
}

/** An outfit's portrait; a new outfit whose portrait is not published yet shows its artwork. */
function OutfitPortrait({ image }: { image: string | null }) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const src = [skinIcon(image), image].find((url) => url && !failed.includes(url));
  return src ? <ContentImg key={src} src={src} alt="" width={40} height={40} onError={() => setFailed((urls) => [...urls, src])} /> : null;
}

/** The event's own poster beside its heading, in a box of the poster's shape; left out
 *  altogether if it will not load, so a broken-image mark never shows. The same file the
 *  schedule and the event's page draw, so a reader who has seen those has it already. */
function EventArt({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : <span className="skin-plan-event-art"><ContentImg src={src} alt="" width={156} height={50} onError={() => setFailed(true)} /></span>;
}

/** Reserve the card's artwork space, but give the image a URL only near the reader. */
function SkinPlannerArt({ image }: { image: string | null }) {
  const t = useSiteText(SKINS_TEXT);
  const [ready, setReady] = useState(false);
  return <span className="skin-plan-art">
    {!image ? <span className="skin-plan-noart">{t('planner.noArtwork')}</span> : ready ? <ContentImg src={image} alt="" /> : <LoadOnScroll inline shown={0} total={1} onMore={() => setReady(true)} />}
  </span>;
}

export default function SkinPlanner({ catalogue, collections, today, now, ids, onChange, owned, budget, eventArt, nested = false }: {
  catalogue: PlannedSkin[];
  collections: SkinCollection[];
  /** YYYY-MM-DD, for which shops are over; null before the reader's clock is known. */
  today: string | null;
  /** Current instant for exact source closing times. */
  now?: number;
  ids: string[];
  onChange: (ids: string[]) => void;
  /** The game skin ids the imported account owns (lib/account), or null without an import. */
  owned: Set<string> | null;
  budget?: SkinBudget;
  /** Each shop's event poster, by the event's name (lib/pulls/skinEventArt.ts). */
  eventArt?: Readonly<Record<string, string>>;
  /** Inside a window whose title is the h2 (the Pull Planner's Skin wishlist): the headings keep
   *  their tags, so their look, and tell a screen reader they sit one level further down. */
  nested?: boolean;
}) {
  const level = (depth: number) => nested ? { 'aria-level': depth + 1 } : {};
  const officialNames = useOfficialRecordNames();
  const t = useSiteText(SKINS_TEXT);
  const qualifier = useTimingQualifier();
  const orderOptions = [{ value: 'closing' as const, label: t('planner.order.closing') }, { value: 'opening' as const, label: t('planner.order.opening') }];
  /* A shop's name is "<event> · <shop>": the event by the game's own name in the reader's language,
     the shop's part by its message (SHOP_LABELS); a label the record adds later shows as written. */
  const shopLabel = (label: string) => {
    const batch = /^Returning outfits — batch (\d+)$/.exec(label);
    if (batch) return t('shop.returningBatch', { n: batch[1] });
    return label === 'Fashion Review' ? t('planner.fashion') : Object.hasOwn(SHOP_LABELS, label) ? t(SHOP_LABELS[label]) : label;
  };
  const shopTitle = (name: string) => { const [event, ...rest] = shopName(name).split(' · '); return [officialNames.eventName(event), ...rest.map(shopLabel)].join(' · '); };
  const [viewing, setViewing] = useState<PlannedSkin | null>(null);
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<ShopOrder>('closing');
  const [shopView, setShopView] = useState<ShopView>('shops');
  const [plannedOnly, setPlannedOnly] = useState(false);
  /* With an imported account the planner opens on the outfits you do not own yet (the owner,
     2026-10-29): what you can still buy. The reader's own pick wins from then on. */
  const [ownedChoice, setOwnedFilter] = useState<Owned | null>(null);
  const ownedFilter: Owned = ownedChoice ?? (owned ? 'missing' : 'all');
  // Only to know whether there is an import to filter by; what is owned is the `owned` prop.
  const account = useAccount();
  // Shops a few at a time, more as the reader scrolls, as every long list on the site grows.
  const SHOPS_PER_STEP = 6;
  const [shopLimit, setShopLimit] = useState(SHOPS_PER_STEP);
  const [cardLimits, setCardLimits] = useState<Record<string, number>>({});
  const CARDS_PER_STEP = 12;
  const [undatedLimit, setUndatedLimit] = useState(CARDS_PER_STEP);

  const byId = useMemo(() => new Map(catalogue.map((skin) => [skin.id, skin])), [catalogue]);
  const isOwned = (skin: PlannedSkin) => !!owned && !!skin.skinId && owned.has(skin.skinId);
  const planned = useMemo(() => new Set(ids), [ids]);
  const shops = useMemo(() => {
    const open = today ? openSkinCollections(collections, today, now) : collections;
    return [...open].sort((a, b) => (order === 'closing' ? a.end.localeCompare(b.end) || a.start.localeCompare(b.start) : a.start.localeCompare(b.start) || a.end.localeCompare(b.end)));
  }, [collections, today, now, order]);
  const undatedSkins = useMemo(() => {
    const listed = new Set(shops.flatMap(shop => shop.skinIds));
    return catalogue.filter(skin => !listed.has(skin.id));
  }, [catalogue, shops]);

  // What the plan costs: outfits the account already owns are left out.
  const plannedSkins = ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  const toBuy = plannedSkins.filter((skin) => !isOwned(skin));
  const ownedPlanned = plannedSkins.length - toBuy.length;
  const missing = ids.filter((id) => !byId.has(id));
  const cost = toBuy.reduce((sum, skin) => sum + skin.op, 0);
  const extra = budget?.extraOP ?? 0;
  const purchases = useMemo(() => skinPurchasePlan(toBuy, shops, extra), [toBuy, shops, extra]);
  const undatedCost = purchases.unscheduled.reduce((sum, skin) => sum + skin.op, 0);
  const short = budget ? Math.max(0, cost + extra - budget.heldOP) : 0;

  const matchingSearch = useMemo(() => {
    const words = query.normalize('NFKC').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    return new Set(catalogue.filter(skin => {
      const text = `${skin.operator} ${skin.name} ${skin.series ?? ''} ${(skin.searchAliases ?? []).join(' ')}`.normalize('NFKC');
      return words.every(word => matchesSearch(text, word));
    }).map(skin => skin.id));
  }, [catalogue, query]);
  const searching = matchingSearch !== null;
  const matches = (skin: PlannedSkin) => (!plannedOnly || planned.has(skin.id))
    && (!matchingSearch || matchingSearch.has(skin.id));
  const shows = (skin: PlannedSkin) => matches(skin) && (!owned || ownedFilter === 'all' || (ownedFilter === 'owned') === isOwned(skin));
  const viewShops = shopView === 'undated' ? [] : shops.filter(shop => shopView === 'fashion' ? !!shop.fashionReview : searching || !shop.fashionReview);
  const viewUndated = shopView === 'fashion' ? []
    : shopView === 'undated' || searching ? undatedSkins : purchases.unscheduled;
  /* What each Owned option would show under the other filters, each outfit once though a
     returning one is in more than one shop. */
  const ownedCounts = countOwned([...new Map([
    ...viewShops.flatMap((shop) => shop.skinIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))),
    ...viewUndated,
  ]
    .filter(matches).map((skin) => [skin.id, skin])).values()], isOwned);
  // The shops with something to show under the search and the chips.
  const visibleShops = viewShops.map((shop) => ({ shop, skins: shop.skinIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])).filter(shows) }))
    .filter(({ skins }) => skins.length > 0);
  // One event can have several returning batches and a separate Fashion Review shop.
  const groups = new Map<string, { id: string; name: string; shops: typeof visibleShops }>();
  for (const row of visibleShops) {
    const name = shopName(row.shop.name).split(' · ')[0];
    const id = `${name} / ${row.shop.start.slice(0, 4)}`;
    const group = groups.get(id) ?? { id, name, shops: [] };
    group.shops.push(row);
    groups.set(id, group);
  }
  const eventGroups = [...groups.values()];
  // On one column the summary stands above the shops and grows with the plan: the pressed card
  // keeps its place on screen.
  const hold = useHeldPlace();
  const toggle = (id: string, card: HTMLElement) => {
    hold(card);
    onChange(planned.has(id) ? ids.filter((value) => value !== id) : [...ids, id]);
  };
  const toggleShopView = (view: 'fashion' | 'undated') => {
    setShopView(current => current === view ? 'shops' : view);
    setShopLimit(SHOPS_PER_STEP);
    setUndatedLimit(CARDS_PER_STEP);
  };

  const card = (skin: PlannedSkin) => {
    const isPlanned = planned.has(skin.id), has = isOwned(skin);
    const outfit = officialNames.outfitName({ skinId: skin.skinId, name: skin.name, model: skin.operator });
    return (
      <article key={skin.id} className={`pick-card pick-card-picture skin-plan-card${has ? ' skin-plan-owned' : ''}`}>
        <button type="button" className="btn-bare skin-plan-view" aria-label={t('planner.view', { operator: officialNames.operatorName(skin.operator), outfit })}
          disabled={!skin.image} onClick={() => setViewing(skin)}>
          <SkinPlannerArt image={skin.image} />
          <span className="skin-plan-card-text">
            <span className="skin-plan-card-operator">{officialNames.operatorName(skin.operator)}</span>
            <b>{outfit}</b>
          </span>
        </button>
        <button type="button" className="btn-bare skin-plan-card-foot" aria-pressed={isPlanned}
          disabled={has}
          aria-label={t(has ? 'planner.cardLabelOwned' : 'planner.cardLabel', { operator: officialNames.operatorName(skin.operator), outfit, op: skin.op })}
          onClick={(event) => toggle(skin.id, event.currentTarget)}>
          <OpAmount op={skin.op} size={18} /><strong>{has ? t('planner.owned') : isPlanned ? t('planner.planned') : t('planner.plan')}</strong>
        </button>
      </article>
    );
  };

  /** The outfits a line of the summary pays for, as the game's own portraits: each opens its art. */
  const portraits = (skins: PlannedSkin[]) => <ul className="skin-plan-portraits">
    {skins.map((skin) => {
      const operator = officialNames.operatorName(skin.operator);
      const outfit = officialNames.outfitName({ skinId: skin.skinId, name: skin.name, model: skin.operator });
      return <li key={skin.id}><button type="button" className="btn-bare" title={`${operator} · ${outfit}`} aria-label={t('planner.view', { operator, outfit })}
        disabled={!skin.image} onClick={() => setViewing(skin)}><OutfitPortrait image={skin.image} /></button></li>;
    })}
  </ul>;

  const visibleUndated = viewUndated.filter(shows);
  const undatedFirst = plannedOnly || shopView === 'undated';
  const undatedSection = visibleUndated.length > 0 && (
    <section className="skin-plan-event-group" aria-label={t('planner.undatedLabel')}>
      <div className="skin-plan-event-head"><h2 className="section-title skin-plan-event" {...level(2)}>{t('planner.undated')}</h2></div>
      <div className="skin-plan-grid">{visibleUndated.slice(0, undatedLimit).map(card)}</div>
      <LoadOnScroll shown={Math.min(undatedLimit, visibleUndated.length)} total={visibleUndated.length} onMore={() => setUndatedLimit(limit => limit + CARDS_PER_STEP)} />
    </section>
  );
  return (
    <div className="skin-plan">
      {viewing?.image && (() => {
        const viewable = [
          ...visibleUndated.filter((s) => !!s.image),
          ...eventGroups.flatMap((g) => g.shops.flatMap((row) => row.skins.filter((s) => !!s.image && shows(s)))),
        ].filter((s, i, arr) => arr.findIndex((x) => x.id === s.id) === i);
        const idx = viewable.findIndex((s) => s.id === viewing.id);
        const canCycle = idx >= 0 && viewable.length > 1;
        return <SkinZoomOverlay voiceOperator={viewing.operator} image={viewing.image} name={`${viewing.operator} — ${viewing.name}`} dynamic={viewing.dynamic ?? null} alternate={viewing.alternate ?? null}
          onPrev={canCycle ? () => setViewing(viewable[(idx - 1 + viewable.length) % viewable.length]) : undefined}
          onNext={canCycle ? () => setViewing(viewable[(idx + 1) % viewable.length]) : undefined}
          positionLabel={canCycle ? t('position', { index: idx + 1, total: viewable.length }) : undefined}
          details={<PlannedSkinDetails skin={viewing} t={t} />} onClose={() => setViewing(null)} />;
      })()}

      <div className="skin-plan-main">
        {/* The search, then the filters on the left and the order on the right: the roster's and
            the skins gallery's row, with the owned filter in the same place. */}
        <div className="skin-plan-toolbar">
          <SearchInput className="skin-plan-search" label={t('planner.search')} value={query} onChange={setQuery} placeholder={t('planner.searchPlaceholder')} />
          <div className="skin-plan-filter-row">
            <button type="button" className="filter-chip" aria-pressed={plannedOnly} onClick={() => setPlannedOnly(!plannedOnly)}>{t('planner.plannedOnly')}</button>
            <button type="button" className="filter-chip" aria-pressed={shopView === 'fashion'} onClick={() => toggleShopView('fashion')}>{t('planner.fashion')}</button>
            <button type="button" className="filter-chip" aria-pressed={shopView === 'undated'} onClick={() => toggleShopView('undated')}>{t('planner.undated')}</button>
            <OwnedFilter label={t('planner.owned.filter')} value={ownedFilter} onChange={setOwnedFilter} account={account} counts={ownedCounts} />
            <span className="toolbar-spacer" aria-hidden="true" />
            {shopView !== 'undated' && <SegmentedControl label={t('planner.orderBy')} value={order} options={orderOptions} onChange={setOrder} />}
          </div>
        </div>
        {undatedFirst && undatedSection}
        {shopView === 'shops' && shops.length === 0 && !undatedSection && <p className="hint">{t('planner.noShops')}</p>}
        {eventGroups.slice(0, shopLimit).map((group) => {
          const ownedSkins = [...new Map(group.shops.flatMap(row => row.skins).filter(isOwned).map(skin => [skin.id, skin])).values()];
          const ownedLimit = cardLimits[`${group.id}:owned`] ?? CARDS_PER_STEP;
          const art = eventArt && Object.hasOwn(eventArt, group.name) ? eventArt[group.name] : null;
          return <section key={group.id} className="skin-plan-event-group" aria-label={officialNames.eventName(group.name)}>
            <div className="skin-plan-event-head">
              {art && <EventArt key={art} src={art} />}
              <h2 className="section-title skin-plan-event" {...level(2)}>{officialNames.eventName(group.name)}</h2>
            </div>
            <div className="skin-plan-batches">
              {group.shops.map(({ shop, skins }) => {
                const inPlan = shop.skinIds.filter((id) => planned.has(id) && byId.has(id) && !isOwned(byId.get(id)!));
                const limit = cardLimits[shop.id] ?? CARDS_PER_STEP;
                const sorted = skins.filter(skin => !isOwned(skin));
                const timing = collectionTiming(shop, qualifier);
                const countdown = today ? shopCountdown(shop, today, t) : null;
                const when = [`${shop.start} – ${shop.end}`, countdown, timing].filter((piece): piece is string => !!piece);
                return <section key={shop.id} className="skin-plan-shop" aria-label={shopTitle(shop.name)}>
                  <div className="skin-plan-shop-head">
                    <h3 {...level(3)}>{shopName(shop.name).split(' · ').slice(1).map(shopLabel).join(' · ') || t('planner.outfits')}</h3>
                    {/* Each piece keeps its "·" on its own line (skin-planner.css), so a wrap never
                        starts a line with one; the spaces between them are where it wraps. */}
                    <span className="skin-plan-shop-dates">{when.map((piece, index) => <Fragment key={index}>{index > 0 && ' '}<span
                      className={piece === countdown && today && shop.start <= today ? 'skin-plan-countdown' : undefined}>{piece}</span></Fragment>)}</span>
                    {/* Beside the shop's name on a phone, where it comes and goes without adding a line. */}
                    {inPlan.length > 0 && <span className="skin-plan-shop-count">{t('planner.shopPlanned', { count: inPlan.length, op: inPlan.reduce((sum, id) => sum + byId.get(id)!.op, 0) })}</span>}
                  </div>
                  <div className="skin-plan-grid">{sorted.slice(0, limit).map(card)}</div>
                  <LoadOnScroll shown={Math.min(limit, sorted.length)} total={sorted.length} onMore={() => setCardLimits(value => ({ ...value, [shop.id]: limit + CARDS_PER_STEP }))} />
                </section>;
              })}
              {ownedSkins.length > 0 && <section className="skin-plan-shop" aria-label={t('planner.ownedOutfits')}><div className="skin-plan-shop-head"><h3 {...level(3)}>{t('planner.ownedOutfits')}</h3></div><div className="skin-plan-grid">{ownedSkins.slice(0, ownedLimit).map(card)}</div><LoadOnScroll shown={Math.min(ownedLimit, ownedSkins.length)} total={ownedSkins.length} onMore={() => setCardLimits(value => ({ ...value, [`${group.id}:owned`]: ownedLimit + CARDS_PER_STEP }))} /></section>}
            </div>
          </section>;
        })}
        <LoadOnScroll shown={Math.min(shopLimit, eventGroups.length)} total={eventGroups.length} onMore={() => setShopLimit(value => value + SHOPS_PER_STEP)} />
        {(shopView !== 'shops' || shops.length > 0) && eventGroups.length === 0 && !undatedSection && <p className="hint">{t('planner.noMatch')}</p>}
        {!undatedFirst && undatedSection}
      </div>

      <aside className="panel skin-plan-summary" aria-label={t('planner.summary')}>
        <h2 className="section-title skin-plan-summary-head" {...level(2)}><span>{t('planner.yourPlan')}</span> <span className="skin-plan-count">{plannedSkins.length}</span></h2>
        <div className="skin-plan-totals" role="status" aria-live="polite">
          <div className="skin-plan-total-primary"><span>{t('planner.toBuy')}</span><strong><OpAmount op={cost} size={28} /></strong></div>
          {budget && <div><span>{t('planner.currentOP')}</span><strong>{t('planner.op', { op: budget.heldOP })}</strong></div>}
          {budget && extra > 0 && <div><span>{t('planner.extraReserve')}</span><strong>{t('planner.op', { op: extra })}</strong></div>}
          {budget && (ids.length > 0 || extra > 0) && (
            <p className={short ? 'pulls-plan-warning' : 'pulls-plan-funded'}>
              {short ? t('planner.short', { count: short }) : t('planner.left', { count: budget.heldOP - cost - extra })}
            </p>
          )}
          {undatedCost > 0 && <div><span>{t('planner.undatedCost')}</span><strong><OpAmount op={undatedCost} size={18} /></strong></div>}
          {ownedPlanned > 0 && <p className="hint">{t('planner.ownedPlanned', { count: ownedPlanned })}</p>}
        </div>
        {purchases.unscheduled.length > 0 && portraits(purchases.unscheduled)}
        {ids.length === 0 && <p className="hint">{t('planner.empty')}</p>}
        {purchases.windows.length > 0 && (
          <div className="skin-plan-deadlines">
            {/* The summary's sub-heading, one level under it, drawn as a small label. */}
            <h4 aria-level={nested ? 4 : 3}>{t('planner.deadlines')}</h4>
            {purchases.windows.map((window) => {
              const balance = budget ? budget.forecastOP(window.end) - window.reserved : null;
              const [event, ...rest] = shopName(window.collection.name).split(' · ');
              const shop = rest.map(shopLabel).join(' · ');
              return (
                <div key={window.collection.id} className="skin-plan-deadline">
                  <div><b>{officialNames.eventName(event)}</b><OpAmount op={window.cost} size={18} /></div>
                  <span>{[shop, window.end].filter(Boolean).join(' · ')}{collectionTimingLabel(window.collection, qualifier)}</span>
                  {portraits(window.skins)}
                  {balance != null && <strong className={balance < 0 ? 'pulls-plan-warning' : 'pulls-plan-funded'}>{balance < 0 ? t('planner.shortBy', { count: -balance }) : t('planner.covered')}</strong>}
                </div>
              );
            })}
          </div>
        )}
        {/* Wishlisted on the Skins page but not sold for Originite Prime (certificates, event
            rewards): kept in the plan, and not priced. */}
        {missing.length > 0 && <p className="hint">{t('planner.unpriced', { names: missing.join(', ') })}</p>}
        {budget && <details className="pulls-disclosure skin-plan-extra"><summary>{extra > 0 ? t('planner.extraOPAmount', { count: extra }) : t('planner.extraOP')}</summary>{budget.extraField}</details>}
      </aside>
    </div>
  );
}
