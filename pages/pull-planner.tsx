import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import { useLivePacks } from '@/lib/pulls/livePacks';
import { activeCardDays, packIncome, planPacks, plannedCardDays, reconcilePackChoices, withPackTickets, type PaidPack, type PackChoices } from '@/lib/pulls/paidPacks';
import { eventOrundumExtras, loginOrundumByDate, selectEventRewardNotice, type EventRewardNotice, type LoginOrundum, type AnnouncedOrundum } from '@/lib/pulls/eventOrundum';
import { compileEventOrundum, compatibleEventOrundum } from '@/lib/pulls/eventOrundumServer';
import { applyShopReview, type ShopReviewCandidate } from '@/lib/skin-shop-review/model';
import { compileShopReview } from '@/lib/skin-shop-review/compile';
import { alignReleasedSkinCollections } from '@/lib/skins/releasedCollections';
import { liveShopReview } from '@/lib/skin-shop-review/server';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import PageMeta from '@/components/layout/PageMeta';
import { ICONS } from '@/components/layout/NavIcons';
import { type RegionalSchedules, regionalPullBanners, regionalPullEvents, regionalSkinCollections, withAnnouncedSkinShops, withLightRegionalTable } from '@/lib/time/regional';
import { planningWindowEnd, planningDayEnd, planningDeadline } from '@/lib/pulls/planningWindows';
import { useReaderValue } from '@/lib/time/readerClock';
import { serverCalendarTime, serverOffsetLabel } from '@/lib/time/servers.mjs';
import NumberInput from '@/components/ui/NumberInput';
import InfoPopover from '@/components/ui/InfoPopover';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { withPullPlannerDynamicArt, loadDynamicArtIndex } from '@/lib/skins/dynamicArtFallback';
import { skinDynamicArt } from '@/lib/skins/dynamicArt';
import { plannerSkinPageData } from '@/lib/skins/skinPageData';
import PaidPacks, { WalletDamage } from '@/components/pulls/PaidPacks';
import BannerPicker from '@/components/pulls/BannerPicker';
import PullBannerRow from '@/components/pulls/PullBannerRow';
import Readout, { ReadoutArm } from '@/components/ui/Readout';
import AvailablePullsDialog from '@/components/pulls/AvailablePullsDialog';
import PullResourceAmounts from '@/components/pulls/PullResourceAmounts';
import { savingsTimeline } from '@/lib/pulls/savingsTimeline';
import SavingsCurve from '@/components/pulls/SavingsCurve';
import workspace from '@/styles/pulls/pulls-workspace.module.css';
import { RewardAmount } from "@/components/pulls/RewardAmount";
import DataLink from '@/components/account/DataLink';
import ImportDialog from '@/components/account/ImportDialog';
import { PastRewards } from '@/components/pulls/PastRewards';
import CertShopPanel from '@/components/pulls/CertShopPanel';
import { dailyRecruitAverage, DEFAULT_DAILY_RECRUITS } from '@/lib/pulls/recruitmentCertificates';
import { certificatePools, recruitmentCertificatePool } from '@/lib/pulls/certificatePoolsServer';
import { importedPotentials, type CertificatePool } from '@/lib/pulls/rosterCertificates';
import { projectCertShops } from '@/lib/pulls/bannerCertificates';
import { certificateSpending, greenCertificateSpending, selectedIncome, usesOriginite, DEFAULT_INCOME_SETTINGS, type IncomeSettings } from '@/lib/pulls/incomeSettings';
import { getAllEvents } from '@/lib/schedule/schedule';
import { getEventCalendar } from '@/lib/home/frontPageContent';
import { PULL_PLAN_EVENT } from '@/lib/polls/pull-poll-sync';
import { currentPullPlan } from '@/lib/pulls/currentPlan';
import { backlogWithStageCosts } from '@/lib/pulls/backlogPageData';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { packSkinPage, restoreSkinPage } from '@/lib/skins/skinPageRows';
import { packBacklogPage, restoreBacklogPage } from '@/lib/pulls/backlogPageRows';
import { ContentImg } from '@/components/content/ContentImage';
import { formatDayMonth, formatDayMonthYear, formatDollars, formatNumber, formatOneDecimal, pullTiming } from '@/lib/pulls/format';
import { pullSkinCollections, skinReleaseDates, type SkinCollection } from '@/lib/pulls/skinCollections';
import { skinShopEventArt } from '@/lib/pulls/skinEventArt';
import { getCalendarEvents } from '@/lib/schedule/globalEvidenceServer';
import { getBannerOdds } from '@/lib/pulls/bannerOdds';
import type { BannerOdds } from '@/lib/pulls/probability';
import type { WishingWallMode } from '@/lib/pulls/wishingWall';
import Link from 'next/link';
import { compatiblePlannerRewards } from '@/lib/pulls/releasedPlannerRewards';
import { fillRerunActivities, getPullEventSchedule, getPullSchedule } from '@/lib/pulls/schedule';
import { readBundledBacklogSources, fillCollabTicketsFromDeployment } from '@/lib/pulls/sources';
import { useRouter } from 'next/router';
import { getAllSkins } from '@/lib/skins/skins';
import StyledSelect from '@/components/ui/StyledSelect';
import PageHeader from '@/components/ui/PageHeader';
import { DetailOptionContent, type DetailOption } from '@/components/pulls/DetailOption';
import { IncludePastCheckbox, IncludeSkinsCheckbox } from '@/components/pulls/IncludePastCheckbox';
import SkinPlanner from '@/components/skins/SkinPlanner';
import { SkinsHelp } from '@/components/pulls/PlannerHelp';
import { skinPlanKeys, useSkinPlan } from '@/lib/skins/skinPlan';
import { useAccount } from '@/lib/account/accountStore';
import { siteServerNow } from '@/lib/time/siteServer';
import { usePastRewards } from '@/lib/pulls/usePastRewards';
import { rosterOperatorIds } from '@/lib/pulls/freeRewards';
import { NO_STAGE_EXCLUSIONS } from '@/lib/pulls/stageKinds';
import { pullSkinCatalogue, skinReservation, type PlannedSkin } from '@/lib/pulls/skins';
import { availableBannerFreePulls, goalsAtBannerEnd, MAX_GOALS, PULL_PLAN_KEY, parsePullPlan, planBudgets, planHorizon, planNumber, validPlanDate, type BannerGoal, type SavedPullPlan } from '@/lib/pulls/plan';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import LockToggle from '@/components/ui/LockToggle';
import { useLock } from '@/lib/ui/useLock';
import { useHeldPlace } from '@/lib/ui/useHeldPlace';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from '@/components/pulls/strings';
import { slot, withSlots } from '@/components/pulls/withSlots';
import {
  ANNIHILATION_WEEKLY_ORUNDUM,
  DAILY_ORUNDUM,
  ORUNDUM_PER_ORIGINITE,
  ORUNDUM_PER_PULL,
  MONTHLY_CARD_DAILY_ORUNDUM,
  MONTHLY_CARD_ORIGINITE,
  WEEKLY_ORUNDUM,
  eventWasCleared,
  rerunsClearedByTicks,
  eventShopPermits,
  bannerHaul,
  incomeBetween,
  monthlyCardIncome,
  eventRewardsEnd,
  remainingEventPermits,
  fillFromDeployment,
  pullsFrom,
  type BacklogSources,
  type Holdings,
  type UpcomingBanner,
  type PullEventReward,
} from '@/lib/pulls/pulls';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A number the reader typed, floored at zero. Empty reads as zero rather than
 *  NaN, because a NaN here propagates into every figure on the page. */
function readNumber(raw: string): number {
  return planNumber(raw);
}

function Field({
  label, unit, value, onChange, icon, readOnly = false,
}: {
  label: string; unit: string; value: string; onChange: (v: string) => void; icon?: string;
  /** Locked (the resources' lock): shown, selectable, not editable. */
  readOnly?: boolean;
}) {
  return (
    <label className="pulls-field" title={icon ? label : undefined}>
      <span className="pulls-field-label">
        {icon && <ContentImg src={icon} alt="" width="28" height="28" />}{label}</span>
      <span className="pulls-field-box">
        <input
          type="text"
          inputMode="numeric"
          onFocus={event => event.currentTarget.select()}
          onClick={event => event.currentTarget.select()}
          value={value}
          readOnly={readOnly}
          onChange={(e) => /^\d{0,8}$/.test(e.target.value) && Number(e.target.value) <= 10_000_000 && onChange(e.target.value)}
          placeholder="0"
          aria-label={label}
        />
        <span className="pulls-field-unit">{unit}</span>
      </span>
    </label>
  );
}

/** One line of the condensed income report: the source, its working, and its pulls. */
function ReportRow({ what, how, pulls, off }: { what: string; how: ReactNode; pulls: number; off: boolean }) {
  const text = useSiteText(PULLS_TEXT);
  return (
    <tr className={off ? 'muted' : undefined}>
      <th scope="row">{what}</th>
      <td>{off ? text('report.off') : how}</td>
      <td>{off ? '—' : formatOneDecimal(pulls)}</td>
    </tr>
  );
}

function RewardNoticeLink({ url, region }: { url: string; region?: string | null }) {
  const text = useSiteText(PULLS_TEXT);
  return <a className="ghost btn-sm" href={url} target="_blank" rel="noreferrer">
    {region ? text('notice.officialRegion', { region }) : text('notice.official')} <ExternalLinkIcon />
  </a>;
}

function EventRewardDates({ event, includeOP }: { event: PullEventReward; includeOP: boolean }) {
  const text = useSiteText(PULLS_TEXT);
  const timingLabel = useTimingLabel();
  const locale = useSiteLocale();
  const op = includeOP && event.op > 0;
  const cnOP = op && event.opSource === 'cn';
  const cnShop = event.shopSource === 'cn' && eventShopPermits(event) > 0;
  const range = text('dates.range', {
    start: event.start.slice(0, 4) === event.end.slice(0, 4) ? formatDayMonth(event.start, locale) : formatDayMonthYear(event.start, locale),
    end: formatDayMonthYear(event.end, locale),
  });
  return <>
    <span>{[range, timingLabel(event.releaseTiming)].filter(Boolean).join(' · ')}</span>
    {(cnOP || cnShop) && <small className={workspace.rewardEstimate}>
      {text(cnOP && cnShop ? 'report.cnBoth' : cnOP ? 'report.cnOP' : 'report.cnPermits')}
    </small>}
    {op && event.opSource === 'median' && <small className={workspace.rewardEstimate}>{text('report.medianOP')}</small>}
  </>;
}

function LoginRewardRow({ resource, rewards, notices, useOP }: {
  resource: 'orundum' | 'originitePrime' | 'permits';
  useOP: boolean;
  rewards: readonly (LoginOrundum & { amount: number })[];
  notices?: Record<string, EventRewardNotice>;
}) {
  const text = useSiteText(PULLS_TEXT);
  if (!rewards.length) return null;

  const icon = resource === 'originitePrime' ? 'op' : resource;
  const excluded = icon === 'op' && !useOP;
  const events = new Map<string, { amount: number; estimated: number }>();
  let total = 0;
  for (const reward of rewards) {
    if ((reward.resource ?? 'orundum') !== resource) continue;
    const event = events.get(reward.event) ?? { amount: 0, estimated: 0 };
    event.amount += reward.amount;
    if (reward.estimated) event.estimated += reward.amount;
    events.set(reward.event, event);
    total += reward.amount;
  }

  if (!total) return null;
  return <tr className={workspace.loginOrundum}>
    <td colSpan={3}>
      <details>
        <summary><span>{text(icon === 'op' ? 'login.op' : icon === 'permits' ? 'login.permits' : 'login.title')}</span>
          <span className={excluded ? 'pulls-report-uncounted' : undefined} title={excluded ? text('resources.opNotCounted') : undefined}>
            <RewardAmount resource={icon} amount={total} iconOnly />
          </span>
        </summary>
        <ul className="reading-copy">
          {Array.from(events, ([name, reward]) => {
            const title = name.replace(/^\[[^\]]+\]\s*/, '');
            const notice = selectEventRewardNotice(notices?.[name], 'en');
            return <li key={name}>
              <span>
                <Link href={`/events/${encodeURIComponent(name)}#rewards/login-event`} prefetch={false}>{title}</Link>
                {reward.estimated > 0 && <small className="hint">{reward.estimated === reward.amount ? text('login.cnEstimate') : text('login.fromCnEstimates', { amount: formatNumber(reward.estimated) })}</small>}
              </span>
              <RewardAmount resource={icon} amount={reward.amount} iconOnly />
              {notice && <InfoPopover label={text('login.notice', { event: title })}>
                <RewardNoticeLink {...notice} />
              </InfoPopover>}
            </li>;
          })}
        </ul>
      </details>
    </td>
  </tr>;
}

function IntelligenceCertificateIcon() {
  return <ContentImg src="/material-icons/Intelligence%20Certificate.webp" alt="" width={24} height={24} />;
}

type PullsProps = { pollBannerNames?: string[]; regionalPools?: Awaited<ReturnType<typeof certificatePools>>['regionalPools']; paidPacks?: PaidPack[]; recruitPool?: CertificatePool; certPools?: Record<string, CertificatePool>; loginOrundum?: LoginOrundum[]; announcedOrundum?: AnnouncedOrundum[]; eventRewardNotices?: Record<string, EventRewardNotice>; cnShopReview?: ShopReviewCandidate | null; skinCollections: SkinCollection[]; /** Each outfit shop's event poster (lib/pulls/skinEventArt.ts). */ skinEventArt?: Record<string, string>; bannerOdds: Record<string, BannerOdds>; scheduledEvents: PullEventReward[]; scheduledBanners: UpcomingBanner[]; skinCatalogue: PlannedSkin[]; backlogSources: BacklogSources };

export default function PullsPage({ pollBannerNames, paidPacks = [], scheduledEvents: globalEvents, scheduledBanners: globalBanners, skinCatalogue, skinCollections: globalCollections, skinEventArt, bannerOdds: globalOdds, certPools: globalPools, regionalPools, recruitPool, backlogSources, loginOrundum = [], announcedOrundum = [], eventRewardNotices }: PullsProps) {
  const text = useSiteText(PULLS_TEXT);
  const timingLabel = useTimingLabel();
  const locale = useSiteLocale();
  const router = useRouter();
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [readoutsArmed, setReadoutsArmed] = useState(false);
  const holdSetting = useHeldPlace();
  const arm = () => { if (!readoutsArmed) setReadoutsArmed(true); };
  const [packChoices, setPackChoices] = useState<PackChoices>({});
  const [selectedOrundumExtras, setSelectedOrundumExtras] = useState<string[]>([]);
  const [availableBanner, setAvailableBanner] = useState<string | null>(null);
  const [skinsOpen, setSkinsOpen] = useState(false);
  const [choosingBanner, setChoosingBanner] = useState(false);
  const [editingBanner, setEditingBanner] = useState<string | null>(null);
  const [reservedOP, setReservedOP] = useState('');
  /* The skin plan the Skin Planner and the Skins page's ☆ share (lib/skins/skinPlan). The OP it
     reserves counts the outfits sold for OP that the imported account does not own yet. */
  const savedSkinKeys = useMemo(() => skinPlanKeys(skinCatalogue), [skinCatalogue]);
  const account = useAccount();
  const { server, schedule, globalSchedule } = useRegionalTime();
  const overrides = regionalPools?.[server];
  const certPools = server === 'en' ? globalPools : overrides?.certPools;
  const bannerOdds = useMemo(() => server === 'en' ? globalOdds : overrides?.bannerOdds ?? {}, [server, globalOdds, overrides]);
  const regionalBanners = useMemo(() => regionalPullBanners(globalBanners, schedule, server), [globalBanners, schedule, server]);
  const scheduledEvents = useMemo(() => regionalPullEvents(globalEvents, schedule, server), [globalEvents, schedule, server]);
  const skinCollections = useMemo(() => {
    const shops = withAnnouncedSkinShops(globalCollections, skinCatalogue, globalSchedule);
    return server === 'en' ? shops : regionalSkinCollections(shops, schedule, server);
  }, [globalCollections, skinCatalogue, globalSchedule, schedule, server]);
  /* The Past events ticks, shared with the OP Tracker (lib/pulls/usePastRewards.ts): ticked
     once per import from its cleared stages, the reader's to change after that. */
  // The Reward Tracker's stage toggles are its own; the forecast counts every stage.
  const past = usePastRewards(backlogSources, NO_STAGE_EXCLUSIONS, null);
  const ownedSkins = useMemo(() => (account ? new Set(account.skins) : null), [account]);
  const ownedPlanKeys = useMemo(() => new Set(skinCatalogue.filter(skin => skin.skinId && ownedSkins?.has(skin.skinId)).flatMap(skin => [skin.id, skin.name])), [skinCatalogue, ownedSkins]);
  const [skinIds, setSkinIds] = useSkinPlan(savedSkinKeys, ownedPlanKeys);
  const skinsToBuy = useMemo(() => {
    const byId = new Map(skinCatalogue.map((skin) => [skin.id, skin]));
    return skinIds.filter((id) => byId.has(id) && !(ownedSkins && byId.get(id)!.skinId && ownedSkins.has(byId.get(id)!.skinId!)));
  }, [skinIds, skinCatalogue, ownedSkins]);
  /* The Skin wishlist's OP is held back from every forecast and budget unless this is off. */
  const [includeSkins, setIncludeSkins] = useState(true);
  const skinBudget = useMemo(() => skinReservation(skinsToBuy, skinCatalogue, readNumber(reservedOP)), [skinsToBuy, skinCatalogue, reservedOP]);
  const reserve = includeSkins ? skinBudget.reserved : 0;
  const [savedGoals, setGoals] = useState<BannerGoal[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [saveBlocked, setSaveBlocked] = useState(false);
  /* Where the plan's saving stands, as a kind the page words (`save.*`); `reason` is the saved
     plan's own refusal, the field it could not read. */
  const [saveStatus, setSaveStatus] = useState<{ kind: 'loading' | 'loadFailed' | 'readFailed' | 'saved' | 'storageUnavailable'; reason?: string }>({ kind: 'loading' });
  /* A ?banner= link to a banner the upcoming schedule does not have. */
  const [notice, setNotice] = useState(false);
  const handledLink = useRef('');
  const [orundum, setOrundum] = useState('');
  const [yellowCerts, setYellowCerts] = useState('');
  const [greenCerts, setGreenCerts] = useState('');
  const [certSpending, setCertSpending] = useState<Record<string, number>>({});
  const [incomeSettings, setIncomeSettings] = useState<IncomeSettings>(DEFAULT_INCOME_SETTINGS);
  const lastCertSelection = useRef<{ yellow: boolean; green: boolean } | null>(null);
  const [originite, setOriginite] = useState('');
  const [permits, setPermits] = useState('');
  const [includeBacklog, setIncludeBacklog] = useState(false);
  /* What the reader has already cleared. Empty means "new account", which is
     the only state where the whole back catalogue is honest. */
  /* Empty until the client picks it: a date computed on the server renders one
     value in the HTML and another after hydration, which React calls a
     mismatch and the reader sees as a flicker. */
  const [until, setUntil] = useState('');
  const [followBanners, setFollowBanners] = useState(true);
  // Keep the legacy subscription toggle for servers without the Global catalogue.
  const [monthlyCard, setMonthlyCard] = useState(false);
  const [includeActiveCard, setIncludeActiveCard] = useState(true);
  const [monthlyCardUntil, setMonthlyCardUntil] = useState('');
  const monthlyCardChosen = useRef(false);
  const lastWrittenPlan = useRef<string | null>(null);
  const [eventPermitOwner, setEventPermitOwner] = useState('');
  const [collectedEventPermits, setCollectedEventPermits] = useState<Record<string, number>>({});
  const [wishingWallMode, setWishingWallMode] = useState<WishingWallMode>('average');
  /* Which banner the reader is saving for. Empty means they are working to a
     plain date instead, which is still a perfectly good question to ask. */
  const [bannerName, setBannerName] = useState('');
  const [clearedReruns, setClearedReruns] = useState<Set<string>>(new Set());
  /* A rerun of an event the Reward Tracker's ticks hold as cleared (the import's clears, or the
     reader's own) pays its Originite no second time: ticked here without asking, as the account
     says so. Before this the planner only knew the ticks a reader made in this dialog, and an
     imported account saw every rerun of its cleared events counted again (2026-10-28). The
     dialog's own ticks (clearedReruns, saved with the plan) stay for what the tracker cannot know. */
  /* Use the imported stage records while present; medals stand in once the game's save
     drops a closed event's stages. Keep uncleared records so an old medal cannot override them. */
  const ownedMedals = useMemo(() => (account?.profile?.medalCollection ? new Set(account.profile.medalCollection.map(medal => medal.id)) : null), [account]);
  const recordedStages = useMemo(() => account?.recordedStages ? new Set(account.recordedStages) : null, [account]);
  /* For an event with no medal set (A Flurry to the Flame), owning its operator stands for the clear. */
  const ownedOperators = useMemo(() => (account ? rosterOperatorIds(account) : null), [account]);
  const tickedReruns = useMemo(() => rerunsClearedByTicks(scheduledEvents, backlogSources.playable, past.doneEvents, past.cleared, backlogSources.stageSanity, ownedMedals, ownedOperators, recordedStages),
    [scheduledEvents, backlogSources, past.doneEvents, past.cleared, ownedMedals, ownedOperators, recordedStages]);
  const clearedAll = useMemo(() => new Set([...clearedReruns, ...tickedReruns]), [clearedReruns, tickedReruns]);
  const [walletFrom, setWalletFrom] = useState('');
  const cardExpiresAt = monthlyCardUntil || (walletFrom === account?.importedAt ? account?.wallet?.monthlyCardUntil : null);
  // Locked by default while the resources are the import's (useLock); the reader's choice stays.
  const [walletLocked, setWalletLocked] = useLock('pulls-resources', !!account?.wallet && walletFrom === account.importedAt);
  const [pastOpen, setPastOpen] = useState(false);

  const nowMs = useReaderValue<number | null>(null, value => value, { tickMs: 1000, onFocus: true });
  const now = useMemo(() => nowMs === null ? null : new Date(nowMs), [nowMs]);

  const offers = useLivePacks(paidPacks, server === 'en', incomeOpen);
  useEffect(() => {
    if (hydrated && !saveBlocked && server === 'en') setPackChoices(previous => reconcilePackChoices(offers, previous));
  }, [hydrated, saveBlocked, server, offers, packChoices]);
  const purchases = account?.server === 'en' ? account.paidPackPurchases : undefined;
  const cardUntil = account ? (account.server === 'en' ? account.wallet?.monthlyCardUntil : null) : cardExpiresAt;
  const registeredAt = account?.server === 'en' ? account.profile?.registeredAt : null;
  const packs = useMemo(() => server === 'en' && nowMs !== null ? planPacks(offers, packChoices, nowMs, purchases, cardUntil, registeredAt) : [],
    [server, nowMs, offers, packChoices, purchases, cardUntil, registeredAt]);
  // A Global purchase has one source of truth. Imported days and Starter days
  // still belong to the forecast when all regular purchases are removed.
  const regular = packs.find(pack => pack.period === 'subscription');
  const activeDays = server === 'en' && nowMs ? activeCardDays(nowMs, cardUntil) : 0;
  const extraCardDays = plannedCardDays(packs);
  const starterDays = extraCardDays - (regular?.quantity ?? 0) * (regular?.cardDays ?? 0);
  const coveredDays = server === 'en' ? activeDays + extraCardDays : undefined;
  const skipDays = includeActiveCard ? 0 : activeDays;
  const countedDays = (coveredDays ?? 0) - skipDays;
  const includeCard = coveredDays === undefined ? monthlyCard : countedDays > 0;
  const purchaseOP = regular ? regular.quantity * regular.originitePrime : 0;
  const cardPrice = regular?.priceUsdCents ? formatDollars(regular.priceUsdCents) : text('packs.unpriced');
  function changePack(id: string, patch: Partial<PackChoices[string]>) {
    setPackChoices(previous => ({ ...previous, [id]: { ...(previous[id] ?? { quantity: 0 }), ...patch } }));
  }
  // Backups and saved plans can load before a newer account or catalogue.
  // Persist the visible quantity so a slot opening tomorrow cannot add spend.
  useEffect(() => {
    if (!hydrated || !regular || saveBlocked) return;
    const choice = packChoices[regular.id];
    if (choice && choice.quantity > regular.remaining) changePack(regular.id, { quantity: regular.remaining });
  }, [hydrated, regular, saveBlocked, packChoices]);
  const scheduledBanners = useMemo(() => withPackTickets(regionalBanners, packs), [regionalBanners, packs]);
  const goals = useMemo(() => goalsAtBannerEnd(savedGoals, scheduledBanners, 'saved-closes'), [savedGoals, scheduledBanners]);
  const packTotal = packIncome(packs, Infinity);

  /* `skins`: take the plan's outfits into the shared skin plan -- for an imported file, not for
     the copy this page saved, which the shared plan already holds and may have moved past. */
  const applyPlan = useCallback((plan: SavedPullPlan, skins: boolean) => {
    setYellowCerts(plan.yellowCerts ?? ''); setGreenCerts(plan.greenCerts ?? ''); setCertSpending(plan.certificateSpending ?? {}); setIncomeSettings(plan.incomeSettings ?? DEFAULT_INCOME_SETTINGS);
    setOrundum(plan.orundum); setOriginite(plan.originite); setPermits(plan.permits); setReservedOP(plan.reservedOP);
    setFollowBanners(plan.followBanners ?? false); setUntil(plan.until); setBannerName(plan.bannerName);
    monthlyCardChosen.current = true;
    setMonthlyCardUntil(plan.monthlyCardUntil ?? '');
    setIncludeActiveCard(plan.includeActiveCard ?? (!plan.monthlyCardUntil || plan.monthlyCard));
    setCollectedEventPermits(plan.collectedEventPermits ?? {});
    setPackChoices(plan.paidPacks ?? {});
    setSelectedOrundumExtras(plan.selectedOrundumExtras ?? []);
    setEventPermitOwner(plan.eventPermitOwner ?? '');
    setMonthlyCard(plan.monthlyCard); setIncludeBacklog(plan.includeBacklog); setIncludeSkins(plan.includeSkins ?? true); setClearedReruns(new Set(plan.clearedReruns));
    setWishingWallMode(plan.wishingWallMode ?? 'average'); setWalletFrom(plan.walletFrom ?? '');
    setGoals(plan.goals);
    if (skins) setSkinIds(plan.skinIds ?? []);
  }, [setSkinIds]);

  useEffect(() => {
    const today = new Date();
    setUntil(new Date(serverCalendarTime(today, siteServerNow()).getTime() + 30 * DAY_MS).toISOString().slice(0, 10));
    try {
      const saved = localStorage.getItem(PULL_PLAN_KEY);
      if (saved) applyPlan(parsePullPlan(saved), false);
    } catch (error) {
      setSaveBlocked(true);
      /* Name the field, so the next refusal says what the save held. */
      setSaveStatus({ kind: 'loadFailed', ...(error instanceof Error ? { reason: error.message } : {}) });
    }
    setHydrated(true);
  }, [applyPlan]);

  useEffect(()=>{
    const receive=()=>{try{const raw=localStorage.getItem(PULL_PLAN_KEY);if(raw&&raw!==lastWrittenPlan.current)applyPlan(parsePullPlan(raw),false);}catch{setSaveStatus({ kind: 'readFailed' });}};
    const storage=(event:StorageEvent)=>{if(event.key===PULL_PLAN_KEY)receive();};
    window.addEventListener(PULL_PLAN_EVENT,receive);window.addEventListener('storage',storage);
    return()=>{window.removeEventListener(PULL_PLAN_EVENT,receive);window.removeEventListener('storage',storage);};
  },[applyPlan]);

  useEffect(() => {
    if (!hydrated || !followBanners || !now) return;
    const last = planBudgets(goals, scheduledBanners, now, () => 0, server).filter(row => !row.issue).at(-1);
    const date = last?.goal.spendOn ?? new Date(serverCalendarTime(now, server).getTime() + 30 * DAY_MS).toISOString().slice(0, 10);
    setUntil(date);
    setBannerName(last?.banner?.name ?? '');
  }, [hydrated, followBanners, now, goals, scheduledBanners, server]);

  const savedPlan = useMemo((): SavedPullPlan => ({ version: 1, orundum, originite, permits, reservedOP, until, followBanners, bannerName, yellowCerts, ...(greenCerts ? { greenCerts } : {}), certificateSpending: certSpending, incomeSettings, selectedOrundumExtras,
    ...(Object.keys(packChoices).length ? { paidPacks: packChoices } : {}),
    /* The Past events ticks live in their own store (lib/pulls/pastProgress.ts), once: an
       account import claims thousands of rewards, more with every event the game adds, and
       a copy of them here outgrew what a plan may hold, so the page refused its own save. */
    monthlyCard, includeActiveCard, ...(cardExpiresAt ? { monthlyCardUntil: cardExpiresAt } : {}), collectedEventPermits, ...(eventPermitOwner ? { eventPermitOwner } : {}), includeBacklog, includeSkins, annihilationDone: false, doneEvents: [], doneKeys: [], clearedReruns: [...clearedReruns], future: {}, manualEventDate: '', goals: savedGoals, skinIds, wishingWallMode,
    ...(walletFrom ? { walletFrom } : {}),
  }), [orundum, originite, permits, reservedOP, until, followBanners, bannerName, yellowCerts, greenCerts, certSpending, incomeSettings, selectedOrundumExtras, packChoices, monthlyCard, includeActiveCard, includeBacklog, includeSkins, clearedReruns, savedGoals, skinIds, wishingWallMode, walletFrom, cardExpiresAt, collectedEventPermits, eventPermitOwner]);

  /* An account import fills resources and card expiry once per import. Only a new
     plan defaults the card checkbox from ownership; later imports preserve the choice. Run after
     the saved plan is applied, so the plan never overwrites a newer import's numbers. */
  useEffect(() => {
    const wallet = account?.wallet;
    if (!hydrated || !wallet || walletFrom === account.importedAt) return;
    setOrundum(String(wallet.orundum)); setOriginite(String(wallet.originitePrime));
    setPermits(String(wallet.permits)); setYellowCerts(String(wallet.yellowCerts));
    if (wallet.greenCerts !== undefined) setGreenCerts(String(wallet.greenCerts));
    if (!monthlyCardChosen.current && !walletFrom) setMonthlyCard(!!wallet.monthlyCardUntil && Date.parse(wallet.monthlyCardUntil) > Date.now());
    monthlyCardChosen.current = true;
    setMonthlyCardUntil(wallet.monthlyCardUntil ?? '');
    const owner = `${account.server}:${account.profile?.uid ?? account.doctor ?? ''}`;
    setCollectedEventPermits(previous => ({ ...(eventPermitOwner && eventPermitOwner !== owner ? {} : previous), ...account.eventPermits }));
    setEventPermitOwner(owner);
    setWalletFrom(account.importedAt);
  }, [hydrated, account, walletFrom, eventPermitOwner]);

  useEffect(() => {
    if (!hydrated || saveBlocked) return;
    try {
      const serialized=JSON.stringify(savedPlan);
      if(localStorage.getItem(PULL_PLAN_KEY)!==serialized){localStorage.setItem(PULL_PLAN_KEY,serialized);lastWrittenPlan.current=serialized;window.dispatchEvent(new Event(PULL_PLAN_EVENT));}
      setSaveStatus({ kind: 'saved' });
    } catch { setSaveStatus({ kind: 'storageUnavailable' }); }
  }, [hydrated, saveBlocked, savedPlan]);



  const held: Holdings = {
    orundum: readNumber(orundum),
    originitePrime: readNumber(originite),
    permits: readNumber(permits),
  };

  const target = useMemo(() => {
    if (!validPlanDate(until)) return null;
    /* A selected banner uses the same exact deadline as its budget row. A custom
       date still means the selected server's complete calendar day. */
    const selected = scheduledBanners.find(banner => banner.name === bannerName);
    const d = selected ? planningDeadline(selected, until) : new Date(planningDayEnd(until, server) - 1);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [until, server, bannerName, scheduledBanners]);

  const banners = useMemo(() => (now ? scheduledBanners.filter(b => planningWindowEnd(b) > now.getTime()).sort((a, b) => a.start.localeCompare(b.start)) : []), [now, scheduledBanners]);
  const rewardEvents = useMemo(() => now ? scheduledEvents.filter(event => eventRewardsEnd(event) > now.getTime()) : [], [now, scheduledEvents]);
  const extraRewards = useMemo(() => now ? eventOrundumExtras(scheduledEvents, announcedOrundum, now, server, eventRewardNotices) : [], [scheduledEvents, announcedOrundum, now, server, eventRewardNotices]);
  const claims = account?.server === server ? account.rewardClaims : undefined;
  const openEventShops = rewardEvents.filter(event => eventShopPermits(event) > 0 && now && Date.parse(event.startAt ?? event.start) <= now.getTime());
  const picked = useMemo(
    () => banners.find((b) => b.name === bannerName) ?? null,
    [banners, bannerName],
  );
  const pickedTiming = pullTiming(picked);

  /* Only what is actually left: a returning player is the normal case, and
     telling somebody with three years of clears that 2,717 OP is waiting would
     be worse than not offering the figure. */
  const backlog = past.remaining;


  /* Potential funds include selected, still-unclaimed content. The holdings
     summary below deliberately excludes these rewards. */
  const inHand: Holdings = {
    orundum: held.orundum + (includeBacklog ? backlog.orundum - backlog.originitePrime * ORUNDUM_PER_ORIGINITE : 0),
    originitePrime: held.originitePrime + (includeBacklog ? backlog.originitePrime : 0),
    permits: held.permits + (includeBacklog ? backlog.permits : 0),
  };

  const rerunOptions = useMemo(() => ({ cleared: clearedAll, wishingWallMode, now: now ?? undefined, collectedPermits: collectedEventPermits }), [clearedAll, wishingWallMode, now, collectedEventPermits]);

  /*
   * The whole calculation at one moment in time.
   *
   * Written once and called for each date that matters -- the target, and, when
   * a banner is picked, its first day and its last. Three near-identical
   * inline sums would have drifted apart the first time anything was added to
   * one of them.
   */
  /* "Use OP for pulls" (on by default): off, no Originite Prime turns into pulls anywhere here --
     held, monthly card, events, back catalogue -- and the Skin wishlist's reservation, which only
     ever came out of OP, then takes nothing. The amounts are still listed, marked as not counted. */
  const useOP = usesOriginite(incomeSettings);
  const opForPulls = useCallback((op: number) => (useOP ? op : 0), [useOP]);
  const totalWithShop = useCallback((when: Date, yellowPulls: number, greenOrundum: number, greenPermits: number, withPacks: boolean) => {
    const inc = selectedIncome(now ? incomeBetween(now, when, server) : incomeBetween(new Date(0), new Date(0), server), incomeSettings);
    const mc = monthlyCardIncome(inc, now ? { from: now, to: when, expiresAt: cardExpiresAt, coveredDays: withPacks ? coveredDays : activeDays, skipDays } : undefined);
    const haul = bannerHaul(rewardEvents, when, rerunOptions);
    const login = now ? loginOrundumByDate(loginOrundum, now, when, claims, server) : [];
    const selectedExtras = extraRewards.filter(reward => reward.start <= +when && selectedOrundumExtras.includes(reward.id));
    const loginTotals: Holdings = { orundum: 0, originitePrime: 0, permits: 0 };
    for (const reward of login) loginTotals[reward.resource ?? 'orundum'] += reward.amount;
    const grants = loginTotals.orundum + selectedExtras.reduce((sum, reward) => sum + reward.amount, 0);
    const bought = packIncome(withPacks ? packs : [], +when);
    const withExtras = {
      ...inc,
      orundum: inc.orundum + greenOrundum + bought.orundum + (includeCard ? mc.orundum : 0) + haul.wishOrundum + grants,
    };
    const grossOP = inHand.originitePrime + bought.originitePrime + haul.op + loginTotals.originitePrime
      + (includeCard ? mc.originitePrime : 0);
    const holdings: Holdings = {
      orundum: inHand.orundum,
      /* A future event's Originite is NOT in hand -- it does not exist until the
         event runs -- so it arrives here rather than in the holdings above. */
      originitePrime: opForPulls(Math.max(0, grossOP - reserve)),
      permits: inHand.permits + bought.permits + haul.permits + loginTotals.permits + yellowPulls + greenPermits,
    };
    /* Banner-locked, so it belongs to the banner being ASKED about and to no
       other date: a limited banner passing in the meantime hands you pulls you
       can only spend on it, which are worth nothing to somebody saving for a
       later one. Kept out of `pullsFrom` and added at the end for the same
       reason permits are -- they are pulls, not currency. */
    const free = picked && now ? availableBannerFreePulls(picked, when, now, goals.find(g => g.banner === picked.name)?.ticketUsed) : 0;
    const p = pullsFrom(holdings, withExtras);
    const recurringHoldings = { orundum: readNumber(orundum), permits: readNumber(permits) + yellowPulls + greenPermits };
    const recurringOP = readNumber(originite) + (includeCard ? mc.originitePrime : 0);
    const recurringIncome = { ...inc, orundum: inc.orundum + greenOrundum + (includeCard ? mc.orundum : 0) };
    const recurringOnly = pullsFrom({ ...recurringHoldings, originitePrime: opForPulls(Math.max(0, recurringOP - reserve)) }, recurringIncome);
    /* The same two sums with nothing held back for the Skin wishlist: the Pull calculation row
       shows what you hold and gain in full, then takes the wishlist off as its own term. */
    const unreserved = pullsFrom({ ...holdings, originitePrime: opForPulls(grossOP) }, withExtras);
    const recurringUnreserved = pullsFrom({ ...recurringHoldings, originitePrime: opForPulls(recurringOP) }, recurringIncome);
    const incomeWithPacks = pullsFrom({
      orundum: recurringHoldings.orundum + bought.orundum,
      permits: recurringHoldings.permits + bought.permits,
      originitePrime: opForPulls(recurringOP + bought.originitePrime),
    }, recurringIncome);
    return {
      bought,
      packGain: incomeWithPacks.pulls - recurringUnreserved.pulls,
      grossOP,
      recurringOnly: recurringOnly.pulls,
      recurringOnlyUnreserved: incomeWithPacks.pulls,
      pulls: { ...p, pulls: p.pulls + free },
      unreservedPulls: unreserved.pulls + free,
      free,
      income: inc,
      card: mc,
      certs: yellowPulls,
      haul, login, selectedExtras,
      resources: {
        held: { orundum: readNumber(orundum), originitePrime: readNumber(originite), permits: readNumber(permits) },
        income: { orundum: recurringIncome.orundum, originitePrime: includeCard ? mc.originitePrime : 0, permits: yellowPulls + greenPermits },
        rewards: { orundum: inHand.orundum - readNumber(orundum) + haul.wishOrundum + grants,
          originitePrime: inHand.originitePrime - readNumber(originite) + haul.op + loginTotals.originitePrime,
          permits: inHand.permits - readNumber(permits) + haul.permits + loginTotals.permits },
      },
      arriving: withExtras.orundum,
    };
  }, [now, packs, rewardEvents, picked, rerunOptions, includeCard, coveredDays, activeDays, skipDays, inHand.orundum, inHand.originitePrime,
    inHand.permits, reserve, orundum, originite, permits, goals, incomeSettings, server, opForPulls, cardExpiresAt, loginOrundum, claims, extraRewards, selectedOrundumExtras]);

  const certShopOn = !!incomeSettings.certificates || !!incomeSettings.greenCertificates;
  const recruitment = useMemo(() => {
    const daily = dailyRecruitAverage(incomeSettings.recruitmentDaily ?? { min: DEFAULT_DAILY_RECRUITS });
    return recruitPool ? { daily, pool: recruitPool } : (incomeSettings.recruitmentPer30Days ?? 0);
  }, [incomeSettings.recruitmentDaily, incomeSettings.recruitmentPer30Days, recruitPool]);
  const ownedPotentials = useMemo(() => importedPotentials(account?.server === server ? account : null), [account, server]);
  const yellowOptions = useMemo(() => ({
    mode: incomeSettings.yellowCertMode ?? 'auto',
    boughtThisMonth: !!incomeSettings.yellowBoughtThisMonth,
  }), [incomeSettings.yellowCertMode, incomeSettings.yellowBoughtThisMonth]);
  const greenOptions = useMemo(() => ({
    tier1Pulls: incomeSettings.greenTier1Pulls ?? 3,
    tier2: incomeSettings.greenTier2 ?? true,
    tier3Pulls: incomeSettings.greenTier3Pulls ?? 0,
    boughtThisMonth: !!incomeSettings.greenBoughtThisMonth,
    includeWeekly: incomeSettings.weekly,
  }), [incomeSettings.greenTier1Pulls, incomeSettings.greenTier2, incomeSettings.greenTier3Pulls, incomeSettings.greenBoughtThisMonth, incomeSettings.weekly]);
  // Both ordinary income and banner-only tickets can fund extra draws and
  // therefore change projected certificate exchanges. Recompute both together.
  const projectShops = useCallback((withPacks: boolean) => now && certShopOn ? projectCertShops({
    goals,
    banners: withPacks ? scheduledBanners : regionalBanners,
    odds: bannerOdds,
    now,
    server,
    yellow: {
      enabled: !!incomeSettings.certificates,
      holdings: readNumber(yellowCerts),
      mode: yellowOptions.mode,
      budgets: certSpending,
      boughtThisMonth: yellowOptions.boughtThisMonth,
    },
    green: {
      enabled: !!incomeSettings.greenCertificates,
      holdings: readNumber(greenCerts),
      ...greenOptions,
    },
    recruitment,
    walletAtWithShop: (when, extraPermits, extraOrundum) => {
      const base = totalWithShop(when, extraPermits, extraOrundum, 0, withPacks);
      return base.pulls.pulls - base.free;
    },
    owned: ownedPotentials,
    pools: certPools,
  }) : null, [
    now, certShopOn, goals, scheduledBanners, regionalBanners, bannerOdds, server,
    incomeSettings.certificates, incomeSettings.greenCertificates,
    yellowCerts, greenCerts, yellowOptions, greenOptions, certSpending,
    recruitment, totalWithShop, ownedPotentials, certPools,
  ]);
  const projected = useMemo(() => projectShops(true), [projectShops]);
  const yellowShopAt = useCallback((when: Date, shops = projected) => certificateSpending(
    now ?? when, when, readNumber(yellowCerts), certSpending, server,
    shops?.yellowCredits, shops?.recruitmentYellowAt, yellowOptions,
  ), [now, yellowCerts, certSpending, server, projected, yellowOptions]);
  const greenShopAt = useCallback((when: Date, shops = projected) => greenCertificateSpending(
    now ?? when, when, readNumber(greenCerts), greenOptions, server,
    shops?.greenCredits, shops?.recruitmentGreenAt,
  ), [now, greenCerts, greenOptions, server, projected]);
  const totalAt = useCallback((when: Date, withPacks = true) => {
    const shops = withPacks || !goals.length ? projected : projectShops(false);
    const yellowShop = incomeSettings.certificates ? yellowShopAt(when, shops) : null;
    const greenShop = incomeSettings.greenCertificates ? greenShopAt(when, shops) : null;
    return {
      ...totalWithShop(when, yellowShop?.pulls ?? 0, greenShop?.orundum ?? 0, greenShop?.permits ?? 0, withPacks),
      yellowShop,
      greenShop,
    };
  }, [totalWithShop, goals.length, projected, projectShops, incomeSettings.certificates, incomeSettings.greenCertificates, yellowShopAt, greenShopAt]);
  const at = useMemo(() => (target ? totalAt(target) : null), [target, totalAt]);
  const income = at?.income ?? selectedIncome(incomeBetween(new Date(0), new Date(0), server), incomeSettings);
  const card = at?.card ?? monthlyCardIncome(income);
  const total = at ? at.pulls : pullsFrom({ ...held, originitePrime: opForPulls(Math.max(0, held.originitePrime - reserve)) }, incomeBetween(new Date(0), new Date(0), server));
  const haul = at ? at.haul : bannerHaul([], new Date(0), rerunOptions);

  const today = pullsFrom({ ...held, originitePrime: opForPulls(Math.max(0, held.originitePrime - reserve)) }, incomeBetween(new Date(0), new Date(0), server));
  /* The Pull calculation row: what you hold, plus income, plus event rewards, all with nothing
     held back, then minus the pulls the Skin wishlist's OP reservation removes -- so the row
     adds up to Before spending, which (like the banner budgets) keeps the reservation. */
  const availableNow = pullsFrom({ ...held, originitePrime: opForPulls(held.originitePrime) }, incomeBetween(new Date(0), new Date(0), server)).pulls;
  const recurringGained = (at?.recurringOnlyUnreserved ?? availableNow) - availableNow;
  const rewardGained = at ? at.unreservedPulls - at.free - at.recurringOnlyUnreserved : 0;
  const skinPlannerHeld = (at ? at.unreservedPulls : availableNow) - total.pulls;


  const budgetRows = useMemo(() => now ? planBudgets(goals, scheduledBanners, now, date => {
    const result = totalAt(date);
    return result.pulls.pulls - result.free;
  }, server) : [], [goals, scheduledBanners, now, totalAt, server]);
  const shopThrough = budgetRows.reduce((latest, row) => {
    if (!row.banner || row.issue) return latest;
    const deadline = planningDeadline(row.banner, row.goal.spendOn);
    return latest && latest > deadline ? latest : deadline;
  }, target);
  const availableRow = budgetRows.find(row => row.goal.banner === availableBanner && !row.issue);
  const availableAt = availableRow?.banner ? totalAt(planningDeadline(availableRow.banner, availableRow.goal.spendOn)) : null;
  const forecastSavings = total.pulls - (at?.free ?? 0);
  // The equation ends at the chart's exact horizon, which can precede
  // the last banner in the footer. Its debit excludes banner-only draws.
  const forecast = useMemo(() => now && target ? savingsTimeline({
    now, target, totalAt, start: today.pulls, end: forecastSavings, server, rows: budgetRows,
    pollBanners: banners.filter(banner => pollBannerNames?.includes(banner.name)),
  }) : [], [now, target, totalAt, today.pulls, forecastSavings, server, budgetRows, banners, pollBannerNames]);
  const forecastEnd = forecast.at(-1);
  const pullsSpent = forecastEnd?.spent ?? 0;
  const remaining = forecastEnd?.remaining ?? forecastSavings;
  const withoutPacks = useMemo(() => packTotal.quantity && target ? totalAt(target, false) : null,
    [packTotal.quantity, target, totalAt]);
  const savingsWithoutPacks = withoutPacks ? withoutPacks.pulls.pulls - withoutPacks.free : forecastSavings;
  const plannedSignIns = at && withoutPacks ? (at.card.orundum - withoutPacks.card.orundum) / MONTHLY_CARD_DAILY_ORUNDUM : 0;
  /* The banner plan is judged through its own last banner, not the Pull calculation's date: the
     savings left once every planned banner has been paid for, at the last one's spending date. */
  const planThrough = now ? planHorizon(goals, serverCalendarTime(now, server).toISOString().slice(0, 10)) : null;
  const savingsAfterPlan = budgetRows.filter(row => !row.expired).at(-1)?.remaining ?? today.pulls;
  const totalShortfall = budgetRows.reduce((max, row) => Math.max(max, row.shortfall), 0);
  const addGoal = useCallback((banner: UpcomingBanner) => {
    setGoals(previous => previous.some(g => g.banner === banner.name) || previous.length >= MAX_GOALS ? previous : [...previous, { banner: banner.name, pulls: 0, spendOn: banner.end, ...(banner.endAt ? { bannerEndAt: banner.endAt } : {}) }]);
  }, []);
  useEffect(() => {
    if (!hydrated || !router.isReady || !now) return;
    const name = router.query.banner;
    if (typeof name !== 'string' || handledLink.current === name) return;
    handledLink.current = name;
    const banner = banners.find(b => b.name === name);
    if (!banner) { setNotice(true); return; }
    addGoal(banner); setEditingBanner(banner.name);
  }, [hydrated, router.isReady, router.query.banner, now, banners, addGoal]);

  const monthlyEnd = new Date((now?.getTime() ?? 0) + 30 * DAY_MS);
  const monthlyBase = selectedIncome(incomeBetween(now ?? monthlyEnd, monthlyEnd, server), incomeSettings);
  const monthlyBonus = monthlyCardIncome(monthlyBase, now ? { from: now, to: monthlyEnd, expiresAt: cardExpiresAt, coveredDays, skipDays } : undefined);
  const monthlyGreen = incomeSettings.greenCertificates ? greenShopAt(monthlyEnd) : null;
  const monthlyYellow = incomeSettings.certificates ? yellowShopAt(monthlyEnd).pulls : 0;
  const monthlyIncome = (monthlyBase.orundum + (monthlyGreen?.orundum ?? 0) + (includeCard ? monthlyBonus.orundum + opForPulls(monthlyBonus.originitePrime + purchaseOP) * ORUNDUM_PER_ORIGINITE : 0)) / ORUNDUM_PER_PULL + (monthlyGreen?.permits ?? 0) + monthlyYellow;
  return <ReadoutArm.Provider value={readoutsArmed}>
    <PageMeta title={text('page.title')} description={text('page.description')} path="/pulls" />
    {/* The site's page header, outside <main> like every page's: it was a 34px
        sentence-case h1 inside main, 12px from the edge on a phone. The shared Import / export
        action opens over this page (components/account/DataLink). */}
    <PageHeader
      eyebrow={text('page.eyebrow')}
      title={text('page.title')}
      sub={server === 'en' ? undefined : <>{text('page.serverNote', { server: server.toUpperCase(), offset: serverOffsetLabel(server) })}</>}
      actions={<DataLink />}
    />
    {/* The reader's first edit, press or choice here arms the readouts, so a figure they
        change ticks and one settling as the plan loads does not (components/ui/Readout).
        Armed on the pointer or key going down, ahead of the edit's own event: a state update
        in the same input or click as a controlled field's change made React drop that change,
        so the first number typed or box ticked was lost. Change catches an edit with neither
        (a paste from the menu, autofill), where the update is safe. */}
    <main className={`pulls-page ${workspace.page}`} onPointerDownCapture={arm} onKeyDownCapture={arm} onChangeCapture={arm}>
      {notice && <p role="status">{text('page.bannerNotScheduled')}</p>}
      {(saveBlocked || saveStatus.kind === 'storageUnavailable') && <p role="alert" className="pulls-plan-warning">{saveStatus.kind === 'loadFailed' && saveStatus.reason !== undefined ? text('save.loadFailedReason', { reason: saveStatus.reason }) : text(`save.${saveStatus.kind}`)}</p>}
      <div className={workspace.sections}>
      <div className={workspace.timeline}>
      <section className={`op-section section-rule ${workspace.forecast}`} aria-label={text('calc.title')}>
        <div className={workspace.calculationHeading}>
          <div className={workspace.calculationTitle}>
            <div className={workspace.forecastLead}><h2>{text('calc.title')}</h2>
              <a href="#pull-resources-heading">{text('wallet.title')} ↓</a>
            </div>
            <p id="calculation-period">{picked
              ? [text(until === picked.end ? 'calc.pickedClose' : 'calc.pickedDay', { banner: picked.name }), timingLabel(pickedTiming)].join(' · ')
              : text(followBanners ? 'calc.next30' : 'calc.custom')}</p>
          </div>
          <div className={workspace.forecastControls}>
            <label className="check"><input type="checkbox" checked={followBanners}
              onChange={event => setFollowBanners(event.target.checked)} />{text('calc.follow')}</label>
            <label className={workspace.forecastDate}>{text('columns.until')}
              <input id="pull-calculation-date" aria-describedby="calculation-period" type="date" value={until}
                onChange={event => {
                  if (event.target.value && !validPlanDate(event.target.value)) return;
                  setFollowBanners(false);
                  setUntil(event.target.value);
                  setBannerName('');
                }} />
            </label>
          </div>
        </div>
        {certShopOn && now && shopThrough && (
          <CertShopPanel
            through={formatDayMonth(serverCalendarTime(shopThrough, server).toISOString().slice(0, 10), locale)}
            settings={incomeSettings}
            onChange={setIncomeSettings}
            yellowHeld={readNumber(yellowCerts)}
            greenCerts={greenCerts}
            onGreenCertsChange={setGreenCerts}
            certSpending={certSpending}
            onCertSpendingChange={(month, amount) => setCertSpending(value => ({ ...value, [month]: amount }))}
            yellowSummary={yellowShopAt(shopThrough)}
            greenSummary={greenShopAt(shopThrough)}
            monthlyRecruitYellow={projected?.recruitmentYellowAt(30 * DAY_MS) ?? 0}
            monthlyRecruitGreen={projected?.recruitmentGreenAt(30 * DAY_MS) ?? 0}
            imported={!!ownedPotentials}
            walletLocked={walletLocked}
          />
        )}

        <dl className={workspace.equation} data-wide={Math.max(forecastSavings, availableNow, pullsSpent) >= 100_000 || undefined}>
          <div><dt>{text('calc.availableNow')}</dt><dd><Readout value={formatNumber(availableNow)} /></dd></div>
          <div><dt>{text('income.title')}</dt><dd><span aria-hidden="true">+</span><Readout value={formatNumber(recurringGained)} index={1} /></dd></div>
          <div><dt>{includeBacklog ? text('rewards.eventAndPast') : text('rewards.event')}</dt><dd><span aria-hidden="true">+</span><Readout value={formatNumber(rewardGained)} index={2} /></dd></div>
          {/* Always shown, "− 0" too, so the row reads the same whatever the wishlist holds; with
              "Use OP for pulls" off it is 0, as the wishlist only ever reserved OP. */}
          <div><dt>{text('calc.skinPlanner')}</dt><dd>
            <span aria-hidden="true">−</span><span className="visually-hidden">{text('calc.minus')} </span>
            <Readout value={formatNumber(Math.max(0, skinPlannerHeld))} index={3} />
          </dd></div>
          <div className={workspace.subtotal}><dt>{text('calc.beforeSpending')}</dt><dd>
            <span aria-hidden="true">=</span><Readout value={formatNumber(forecastSavings)} index={4} />
          </dd></div>
          <div className={workspace.debit} title={text('calc.spentHint')}><dt>{text('calc.pullsSpent')}</dt><dd>
            <span aria-hidden="true">−</span><span className="visually-hidden">{text('calc.minus')} </span>
            <Readout value={formatNumber(pullsSpent)} index={5} />
          </dd></div>
          <div className={workspace.forecastTotal} data-short={remaining < 0 || undefined}>
            <dt>{text('calc.remaining')}</dt>
            <dd><span aria-hidden="true">=</span><Readout value={formatNumber(remaining)} index={6} />
              <small> {text(Math.abs(remaining) === 1 ? 'amount.pulls.one' : 'amount.pulls.unit')}</small>
            </dd>
          </div>
        </dl>
        <SavingsCurve samples={forecast} server={server} />
        {!!packTotal.quantity && <div className={workspace.forecastFooter}>
          <p className={workspace.comparison} aria-live="polite">
            <span>{text('calc.withoutPacks')}</span>
            <strong><Readout value={formatNumber(savingsWithoutPacks)} index={7} /> {text(savingsWithoutPacks === 1 ? 'amount.pulls.one' : 'amount.pulls.unit')}</strong>
          </p>
          <WalletDamage total={packTotal} useOP={useOP} signIns={plannedSignIns}
            mode={at?.bought.quantity === packTotal.quantity ? 'included' : 'planned'} />
        </div>}
      </section>
      <section className={`op-section section-rule ${workspace.plan}`} aria-label={text('plan.label')}>
        <div className={workspace.planHeading}><h2>{text('plan.title')} <span>{goals.length}</span></h2><button className={`primary btn-sm ${workspace.add}`} type="button" aria-haspopup="dialog" onClick={() => setChoosingBanner(true)}>{text('plan.add')}</button></div>
        <div className={workspace.columns}><span>{text('columns.operators')}</span><span>{text('columns.until')}</span><span>{text('columns.pulls')}</span><span>{text('columns.available')}</span><span>{text('columns.allGoals')}</span><span>{text('columns.left')}</span><span /></div>
        {budgetRows.map((row, index) => <PullBannerRow key={row.goal.banner} index={index} row={row} rules={bannerOdds[row.goal.banner]} expanded={editingBanner===row.goal.banner} onExpand={() => setEditingBanner(editingBanner===row.goal.banner ? null : row.goal.banner)} onAvailable={() => setAvailableBanner(row.goal.banner)} onChange={goal => setGoals(prev => prev.map(saved => saved.banner === goal.banner
          ? { ...goal, spendOn: saved.spendOn, bannerEndAt: saved.bannerEndAt } : saved))} onRemove={()=>setGoals(prev=>prev.filter(g=>g.banner!==row.goal.banner))} />)}
        {!goals.length && <div className={workspace.empty}>{text('plan.empty')}</div>}
        <footer className={workspace.planFooter}><span>{!goals.length ? text('plan.noSpending') : totalShortfall ? text('plan.attention') : text('plan.covered')}<small>{planThrough
          ? text(goals.length > 1 ? 'plan.throughLast' : 'plan.through', { date: formatDayMonthYear(planThrough, locale) })
          : text(goals.length > 1 ? 'plan.throughTodayLast' : 'plan.throughToday')}</small></span><span>{text('plan.savings')} <strong className={savingsAfterPlan < 0 ? workspace.negative : ''}><Readout value={savingsAfterPlan} index={budgetRows.length} /><small> {text(Math.abs(savingsAfterPlan) === 1 ? 'amount.pulls.one' : 'amount.pulls.unit')}</small></strong></span></footer>
        {/* Whether the Skin wishlist eats into these budgets, in so many words: its OP comes off
            every forecast while its Include is on (the Skin wishlist frame above). */}
        {skinBudget.reserved > 0 && (
          <p className={`hint ${workspace.planNote}`}>
            {includeSkins
              ? text('plan.skinsHeld', { amount: formatNumber(skinBudget.reserved) })
              : text('plan.skinsFree', { amount: formatNumber(skinBudget.reserved) })}
          </p>
        )}
      </section>
      </div>
      {/* On narrow screens the purchase summary expands above the settings. Keep
          the edited checkbox under the reader's finger when the forecast changes. */}
      <section className={`op-section section-rule ${workspace.overview}`} aria-labelledby="pull-resources-heading"
        onChangeCapture={event => {
          if (event.target instanceof HTMLInputElement && event.target.type === 'checkbox') holdSetting(event.target);
        }}>
        <div className={workspace.walletHeading}>
          <h2 id="pull-resources-heading" tabIndex={-1} className={workspace.resourceHeading}>{text('wallet.title')}</h2>
          <div className={workspace.walletLock}><LockToggle what={text('wallet.lockWhat')} locked={walletLocked} onChange={setWalletLocked} /></div>
        </div>
        <div className={workspace.wallet}>
          <Field label={text('wallet.orundum')} unit="" icon="/material-icons/Orundum.webp" value={orundum} onChange={setOrundum} readOnly={walletLocked} />
          <Field label={text('wallet.originite')} unit="" icon="/material-icons/Originite%20Prime.webp" value={originite} onChange={setOriginite} readOnly={walletLocked} />
          <Field label={text('wallet.permits')} unit="" icon="/material-icons/Headhunting%20Permit.webp" value={permits} onChange={setPermits} readOnly={walletLocked} />
          <Field label={text('wallet.yellowCerts')} unit="" icon="/material-icons/Distinction%20Certificate.webp" value={yellowCerts} onChange={setYellowCerts} readOnly={walletLocked} />
          {account?.wallet && walletFrom === account.importedAt
            ? <p className={`hint ${workspace.walletNote}`}>{text('wallet.imported', { date: formatDayMonthYear(account.importedAt.slice(0, 10), locale) })}</p>
            : account && !account.wallet && <div className={workspace.walletNote}><DataLink /></div>}
        </div>
        {skinBudget.missing.length > 0 && <p className="pulls-plan-warning">{text('wallet.skinPricesMissing')}</p>}
        <div className={workspace.incomeRow}>
            {/* Six settings, each a real checkbox (.check): #64 had made them highlighted
                .tgl buttons, and the maintainer asked for the checkboxes back. */}
            <div className="pulls-recurring-grid" role="group" aria-label={text('recurring.label')}>{([['daily', text('recurring.daily'), text('recurring.perDay', { amount: DAILY_ORUNDUM })], ['weekly', text('recurring.weekly'), text('recurring.perWeek', { amount: WEEKLY_ORUNDUM })], ['annihilation', text('recurring.annihilation'), text('recurring.perWeek', { amount: ANNIHILATION_WEEKLY_ORUNDUM })]] as const).map(([key, label, rate]) => <label key={key} className="check" title={rate}><input type="checkbox" checked={!!incomeSettings[key]} onChange={event => setIncomeSettings(previous => ({ ...previous, [key]: event.target.checked }))} />{label}</label>)}<label className="check" title={text('recurring.certShopTitle')}><input type="checkbox" checked={certShopOn} onChange={event => {
              const checked = event.target.checked;
              setIncomeSettings(previous => {
                if (!checked) {
                  lastCertSelection.current = { yellow: !!previous.certificates, green: !!previous.greenCertificates };
                  return { ...previous, certificates: false, greenCertificates: false };
                }
                const restored = lastCertSelection.current;
                const yellow = restored ? (restored.yellow || !restored.green) : true;
                const green = restored ? (restored.green || !restored.yellow) : true;
                return { ...previous, certificates: yellow, greenCertificates: green };
              });
            }} />{text('recurring.certShop')}</label>
              {server === 'en' ? <label className="check" title={!regular ? text('packs.cardInactive') : !regular.remaining
                ? text('packs.atCap') : text('packs.planHint', { price: cardPrice })}>
                <input type="checkbox" checked={!!regular?.quantity} disabled={!regular?.remaining}
                  onChange={event => regular && changePack(regular.id, { quantity: event.target.checked ? 1 : 0 })} />
                {text('packs.planCard')}
              </label> : <label className="check"><input type="checkbox" checked={monthlyCard}
                onChange={event => { monthlyCardChosen.current = true; setMonthlyCard(event.target.checked); }} />{text('recurring.monthlyCard')}</label>}
              <label className="check" title={text('recurring.useOpTitle')}><input type="checkbox" checked={useOP} onChange={event => setIncomeSettings(previous => ({ ...previous, originite: event.target.checked }))} />{text('recurring.useOp')}</label>
              {!!coveredDays && <div className={workspace.cardSummary}>
                {activeDays > 0 && <label className="check">
                  <input type="checkbox" checked={includeActiveCard} onChange={event => setIncludeActiveCard(event.target.checked)} />
                  {activeDays === 1 ? text('packs.activeDay') : text('packs.activeDays', { days: activeDays })}
                </label>}
                <small className="hint" aria-live="polite">{[
                  regular && !regular.remaining && text('packs.atCap'),
                  !!regular?.quantity && text('packs.cardCost', { quantity: regular.quantity, price: cardPrice, op: purchaseOP }),
                  starterDays > 0 && text('packs.starterDays', { days: starterDays }),
                  countedDays > 0 && text(countedDays === 1 ? 'packs.cardRemainder' : 'packs.cardRate', { days: countedDays, orundum: MONTHLY_CARD_DAILY_ORUNDUM }),
                  !!skipDays && countedDays > 0 && text('packs.afterActive'),
                ].filter(Boolean).join(' · ')}</small>
              </div>}
            </div>
<div className={workspace.rate}><strong>{formatOneDecimal(monthlyIncome)}</strong><span>{text('recurring.rate')}</span></div></div>
        <div className={workspace.utilities}>
          <button type="button" id="tab-income" aria-haspopup="dialog" onClick={() => setIncomeOpen(true)}><span>{text('income.title')}</span><span aria-hidden="true">+</span></button>
          {/* One frame, "PAST EVENTS  [ ] Include  +" (the maintainer, 2026-09-27): the
              disclosure button is the frame -- it paints the box like its two siblings and
              is the hit area everywhere but the setting -- and the checkbox is its SIBLING
              laid over it, never inside it (a <button> may not hold an input, and the
              accessibility tree flattens one that does). */}
          <div className={workspace.pastUtility}>
            <button type="button" id="tab-past" aria-haspopup="dialog" onClick={() => setPastOpen(true)}><span>{text('pastEvents.title')}</span><span aria-hidden="true">+</span></button>
            <IncludePastCheckbox checked={includeBacklog} onChange={setIncludeBacklog} />
          </div>
          {/* The same frame as Past events: the wishlist's own Include, whether its OP is held
              back from the pulls and the banner budgets. */}
          <div className={workspace.pastUtility}>
            <button type="button" id="tab-skins" aria-haspopup="dialog" onClick={() => setSkinsOpen(true)}><span>{text('skins.title')} <b>{skinIds.length}</b> <small>{includeSkins ? text('skins.reserved', { amount: skinBudget.reserved }) : text('skins.notCounted')}</small></span><span aria-hidden="true">+</span></button>
            <IncludeSkinsCheckbox checked={includeSkins} onChange={setIncludeSkins} />
          </div>
        </div>
      </section>
      </div>
    </main>
    {availableRow && availableAt && <AvailablePullsDialog row={availableRow} holdings={availableNow}
      income={availableAt.recurringOnlyUnreserved - availableNow - availableAt.packGain}
      packGain={availableAt.packGain} bought={availableAt.bought}
      rewards={availableAt.unreservedPulls - availableAt.free - availableAt.recurringOnlyUnreserved}
      reserved={availableAt.unreservedPulls - availableAt.pulls.pulls}
      resources={availableAt.resources} reservedOP={reserve} useOP={useOP}
      stageClearOP={availableAt.haul.op} hasPastClears={availableAt.haul.skipped.length > 0}
      includePast={includeBacklog} onClose={() => setAvailableBanner(null)} />}
    {incomeOpen && (
      <ImportDialog title={text('income.title')} className="pulls-income-dialog" onClose={() => setIncomeOpen(false)} actions={
        <InfoPopover label={text('income.about')}>
          <p>{text('income.aboutReset')}</p>
          <p>{text('income.aboutReruns')}</p>
          <p>{text('income.aboutPermits')}</p>
          {server !== 'en' && monthlyCard && !cardExpiresAt && <p>{text('income.aboutCard')}</p>}
        </InfoPopover>
      }>
        <div className="pulls-income-body">
            <div className="pulls-target-row"><StyledSelect<DetailOption> label={text('income.forecastBanner')} menuMinWidth={320} value={bannerName} onChange={name => { setFollowBanners(false); setBannerName(name); const banner = banners.find(b => b.name === name); if (banner) setUntil(banner.end); }}
            renderOption={option => <DetailOptionContent option={option} />} renderValue={option => <DetailOptionContent option={option} compact />}
            options={[{ value: '', label: text('income.chooseBanner') }, ...banners.map((b): DetailOption => {
              const rateUp = bannerOdds[b.name]?.operators.filter(operator => operator.kind === 'featured') ?? [];
              const dateLabel = (date: string, year: boolean) => (year ? formatDayMonthYear(date, locale) : formatDayMonth(date, locale));
              return { value: b.name, label: (rateUp.length ? rateUp.map(operator => operator.name) : b.sixStars).join(' · ') || bannerDisplayName(b.name),
                detail: bannerDisplayName(b.name).replace(/^\[[^\]]*\]\s*/, ''),
                meta: [timingLabel(pullTiming(b)), text('dates.range', { start: dateLabel(b.start, b.start.slice(0, 4) !== b.end.slice(0, 4)), end: dateLabel(b.end, true) })].join(' · '),
                portraits: rateUp.filter(operator => operator.icon).map(operator => ({ name: operator.name, src: operator.icon! })) };
            })]} />
            <input id="forecast-date" type="date" className="pulls-date" aria-label={text('income.forecastDate')} max="2099-12-31" value={until} min={now?.toISOString().slice(0, 10)} onChange={e => { if (e.target.value && !validPlanDate(e.target.value)) return; setFollowBanners(false); setUntil(e.target.value); setBannerName(''); }} />
            <div className="pulls-day-options" role="group" aria-label={text('income.forecastDay')}>{(['start', 'end'] as const).map(day => <button type="button" key={day} className="filter-chip" disabled={!picked} aria-pressed={!!picked && until === picked[day]} onClick={() => { if (picked) { setFollowBanners(false); setUntil(picked[day]); } }}>{day === 'start' ? text('income.firstDay') : text('income.lastDay')}</button>)}</div>
          </div>
          {picked && <div className="pulls-target-preview">
            {picked.image ? <ContentImg src={picked.image} alt="" /> : <span className="pulls-target-preview-art" aria-hidden="true" />}<span><b>{picked.sixStars.join(' · ') || bannerDisplayName(picked.name)}</b><small>{[text('dates.range', { start: picked.start, end: picked.end }), timingLabel(pickedTiming), until === picked.end && text('income.throughClose')].filter(Boolean).join(' · ')}</small></span></div>}
          {packs.length > 0 && <PaidPacks packs={packs} total={packTotal} useOP={useOP}
            needsImport={account?.server === 'en' && packs.some(pack => pack.needsImport)}
            onChange={changePack} />}
          {extraRewards.length > 0 && <section className={workspace.incomeOptions} aria-labelledby="pull-orundum-extras">
            <h3 id="pull-orundum-extras">{text('optional.title')}</h3>
            <ul className={workspace.optionalRewards}>
              {extraRewards.map(reward => <li key={reward.id}>
                <label className={`check ${workspace.rewardOption}`}>
                  <input type="checkbox" checked={selectedOrundumExtras.includes(reward.id)}
                    onChange={e => setSelectedOrundumExtras(ids => e.target.checked ? [...ids, reward.id] : ids.filter(id => id !== reward.id))} />
                  <span className={workspace.rewardIcon} aria-hidden="true">{reward.kind === 'rerun' ? <IntelligenceCertificateIcon /> : ICONS[reward.kind === 'questionnaire' ? 'polls' : 'changelog']}</span>
                  <span className={workspace.rewardTitle}>{reward.title}</span>
                  <RewardAmount resource="orundum" amount={reward.amount} iconOnly />
                </label>
                <InfoPopover label={text('optional.about', { reward: reward.title })}>
                  <p>{reward.eligibility ?? text('optional.rerunEligibility')}</p>
                  {reward.source && <RewardNoticeLink url={reward.source} region={reward.sourceRegion} />}
                </InfoPopover>
              </li>)}
            </ul>
          </section>}
          {openEventShops.length > 0 && <section className={workspace.incomeOptions} aria-labelledby="pull-collected-permits">
            <h3 id="pull-collected-permits">{text('permits.title')}</h3>
            <div className={workspace.eventPermits}>{openEventShops.map(event => {
              const key = event.cnAct ?? event.name;
              const maxPermits = eventShopPermits(event);
              const imported = account?.eventPermits?.[key] !== undefined && collectedEventPermits[key] === account.eventPermits[key];
              return <label key={key}>
                <span>{(event.event ?? event.name).replace(/^\[[^\]]*\]\s*/, '')}<small className="hint">{text(imported ? 'permits.shopClosesImported' : 'permits.shopCloses', { date: formatDayMonthYear((event.shopEndAt ?? event.end).slice(0, 10), locale) })}</small></span>
                <span className={workspace.permitCount}>
                  <NumberInput className="number-input" min="0" max={maxPermits} step="1" aria-label={text('permits.collected', { event: event.name })} value={collectedEventPermits[key] ?? 0} onChange={e => setCollectedEventPermits(value => ({ ...value, [key]: Math.max(0, Math.min(maxPermits, Math.floor(Number(e.target.value) || 0))) }))} />
                  <span aria-hidden="true">/</span><RewardAmount resource="permits" amount={maxPermits} iconOnly />
                </span>
              </label>;
            })}</div>
          </section>}
          {/* The condensed report (the maintainer, 2026-10-02): every source on one line, with
              its working and what it is worth in pulls, then the two figures the forecast
              adds. Off sources stay listed, muted, so the list reads the same every time. */}
          <table className="pulls-report">
            <thead><tr><th scope="col">{text('report.source')}</th><th scope="col">{text('report.working')}</th><th scope="col">{text('report.pulls')}</th></tr></thead>
            <tbody>
              <ReportRow what={text('recurring.daily')} how={text('report.resets', { count: income.days, amount: DAILY_ORUNDUM })} pulls={income.daily / ORUNDUM_PER_PULL} off={!incomeSettings.daily} />
              <ReportRow what={text('recurring.weekly')} how={text('report.resets', { count: income.weeks, amount: WEEKLY_ORUNDUM })} pulls={income.weekly / ORUNDUM_PER_PULL} off={!incomeSettings.weekly} />
              <ReportRow what={text('recurring.annihilation')} how={text('report.weeks', { count: income.weeks, amount: ANNIHILATION_WEEKLY_ORUNDUM })} pulls={income.annihilation / ORUNDUM_PER_PULL} off={!incomeSettings.annihilation} />
              <ReportRow what={text('recurring.monthlyCard')} how={<>
                {text(server === 'en' ? 'report.cardDays' : 'report.monthlyCard', { days: card.orundum / MONTHLY_CARD_DAILY_ORUNDUM, orundum: MONTHLY_CARD_DAILY_ORUNDUM, cards: card.cards, op: MONTHLY_CARD_ORIGINITE })}
                {server !== 'en' && cardExpiresAt && <small className={`hint ${workspace.renewalDate}`}>{text('report.renewals', { date: formatDayMonthYear(cardExpiresAt.slice(0, 10), locale) })}</small>}
              </>} pulls={includeCard ? (card.orundum + opForPulls(card.originitePrime) * ORUNDUM_PER_ORIGINITE) / ORUNDUM_PER_PULL : 0} off={!includeCard} />
              <ReportRow
                what={text('cert.green.shop')}
                how={at?.greenShop
                  ? at.greenShop.pulls > 0
                    ? text('report.green', { orundum: formatNumber(at.greenShop.orundum), permits: at.greenShop.permits, spent: formatNumber(at.greenShop.spent) })
                    : text('report.greenNone', { left: formatNumber(at.greenShop.left) })
                  : text('report.off')}
                pulls={at?.greenShop ? at.greenShop.orundum / ORUNDUM_PER_PULL + at.greenShop.permits : 0}
                off={!incomeSettings.greenCertificates}
              />
              <ReportRow
                what={text('cert.yellow.shop')}
                how={at?.yellowShop
                  ? text(yellowOptions.mode === 'manual' ? 'report.yellowManual' : 'report.yellowAuto', { spent: formatNumber(at.yellowShop.spent), left: formatNumber(at.yellowShop.left) })
                  : text('report.off')}
                pulls={at?.yellowShop?.pulls ?? 0}
                off={!incomeSettings.certificates}
              />
              {at && (at.bought.orundum > 0 || at.bought.permits > 0 || at.bought.originitePrime > 0) && <ReportRow
                what={text(at.bought.predictedPricing ? 'packs.forecast' : 'packs.title')} how={<PullResourceAmounts amounts={at.bought} useOP={useOP} />} pulls={at.packGain} off={false} />}
              <tr className="pulls-report-sum"><th scope="row">{text('income.title')}</th><td>{text('report.incomeSum')}</td><td>{recurringGained}</td></tr>
            </tbody>
            <tbody>
              <tr className="pulls-report-group"><th scope="rowgroup" colSpan={3}>{text('rewards.event')} <span className="hint">{until ? text('report.by', { date: until }) : text('report.byTheDate')}</span></th></tr>
              {haul.counted.map((b) => {
                const cleared = eventWasCleared(b, clearedAll);
                const fromTicks = tickedReruns.has(b.name);
                const name = (b.event ?? b.name).replace(/^\[[^\]]*\]\s*/, '');
                return (
                  <tr key={b.name} className={cleared ? 'muted' : undefined}>
                    <th scope="row">{name}</th>
                    <td><EventRewardDates event={b} includeOP={!cleared} />{b.rerun && b.op > 0 && <label className="check pulls-tick" title={fromTicks ? text('report.clearedOnAccount') : undefined}>
                      <input type="checkbox" checked={cleared} disabled={fromTicks} aria-label={text('report.alreadyClearedEvent', { event: name })}
                        onChange={() => setClearedReruns(previous => {
                          const next = new Set(previous);
                          if (eventWasCleared(b, next)) [b.name, ...(b.legacyNames ?? [])].forEach(n => next.delete(n));
                          else next.add(b.name);
                          return next;
                        })} />
                      {text('report.alreadyCleared')}
                    </label>}</td>
                    <td><span className="pulls-report-amounts">
                      <span className={useOP ? undefined : 'pulls-report-uncounted'} title={useOP ? undefined : text('resources.opNotCounted')}><RewardAmount resource="op" amount={cleared ? 0 : b.op} /></span>
                      {eventShopPermits(b) > 0 ? <RewardAmount resource="permits" amount={remainingEventPermits(b, collectedEventPermits)} /> : <span aria-hidden="true" />}
                    </span></td>
                  </tr>
                );
              })}
              {haul.skipped.map((b) => (
                <tr key={b.name}><th scope="row">{(b.event ?? b.name).replace(/^\[[^\]]*\]\s*/, '')}</th><td><EventRewardDates event={b} includeOP={false} /></td><td><RewardAmount resource="permits" amount={remainingEventPermits(b, collectedEventPermits)} /></td></tr>
              ))}
              {haul.counted.length === 0 && haul.skipped.length === 0 && <tr className="muted"><td colSpan={3}>{text('report.noEvents')}</td></tr>}
              <tr>
                <th scope="row">{text('wish.title')}</th>
                <td>
                  <div className="pulls-wish-options" role="radiogroup" aria-label={text('wish.title')}>
                    {(['minimum', 'average', 'lucky'] as const).map(mode => <label key={mode} className={`pulls-wish-option${wishingWallMode === mode ? ' on' : ''}`} title={text(`wish.${mode}.rate`)}>
                      <input type="radio" name="wishing-wall" value={mode} checked={wishingWallMode === mode} onChange={() => setWishingWallMode(mode)} />
                      <span><b>{text(`wish.${mode}`)}</b></span>
                    </label>)}
                  </div>
                  {haul.wishOrundum > 0 && <span className="hint"> {text('wish.days', { count: haul.wishWalls.reduce((n, b) => n + b.wishDays, 0) })}</span>}
                </td>
                <td>{formatOneDecimal(haul.wishOrundum / ORUNDUM_PER_PULL)}</td>
              </tr>
              {at && (['orundum', 'originitePrime', 'permits'] as const).map(resource =>
                <LoginRewardRow key={resource} resource={resource} rewards={at.login} notices={eventRewardNotices} useOP={useOP} />)}
              {at?.selectedExtras.map(reward => <ReportRow key={reward.id} what={reward.title}
                how={<span className={workspace.rewardSource}>{reward.kind === 'rerun' && <span title={text('optional.certShop')}><IntelligenceCertificateIcon /><span className="visually-hidden">{text('optional.certShop')}</span></span>}
                  <RewardAmount resource="orundum" amount={reward.amount} /></span>} pulls={reward.amount / ORUNDUM_PER_PULL} off={false} />)}
              <tr className="pulls-report-sum"><th scope="row">{includeBacklog ? text('rewards.eventAndPast') : text('rewards.event')}</th><td>{at && <PullResourceAmounts amounts={at.resources.rewards} useOP={useOP} />}<span>{useOP ? text('report.wholePulls') : text('report.wholePullsOpOff')}</span></td><td>{rewardGained}</td></tr>
            </tbody>
          </table>
        </div>
      </ImportDialog>
    )}
    {/* The banner picker opens over the page like Income and the Skin wishlist; adding a banner
        leaves it open, so several can be added in one go. */}
    {choosingBanner && (
      <ImportDialog title={text('plan.addTitle')} className="pulls-banner-dialog" onClose={() => setChoosingBanner(false)}>
        <BannerPicker banners={banners} selected={goals.map(goal => goal.banner)} odds={bannerOdds} onAdd={addGoal} />
      </ImportDialog>
    )}
    {skinsOpen && (
      <ImportDialog title={text('skins.title')} className="pulls-skins-dialog" onClose={() => setSkinsOpen(false)}>
        <div id="panel-skins" className="pulls-skins-body">
            {/* The Skin Planner's own view, with this plan's OP set against it. */}
          <div className="pulls-panel-head"><p className="hint">{withSlots(text('skins.samePlan', { planner: slot('planner') }), { planner: <Link prefetch={false} href="/skin-planner">{text('skins.planner')}</Link> })}</p><SkinsHelp /></div>
          <SkinPlanner collections={skinCollections} today={now ? serverCalendarTime(now, server).toISOString().slice(0, 10) : null} now={now?.getTime()} catalogue={skinCatalogue} ids={skinIds} onChange={setSkinIds} owned={ownedSkins} eventArt={skinEventArt} nested
            budget={{ heldOP: held.originitePrime, extraOP: readNumber(reservedOP), forecastOP: (date) => totalAt(new Date(planningDayEnd(date, server) - 1)).grossOP,
              extraField: <Field label={text('skins.extraReserve')} unit={text('amount.op.unit')} value={reservedOP} onChange={setReservedOP} /> }} />
        </div>
      </ImportDialog>
    )}
    {pastOpen && (
      <ImportDialog title={text('pastEvents.title')} className="pulls-past-dialog" onClose={() => setPastOpen(false)}>
        <PastRewards backlog={past.counting} dropped={past.dropped} doneKeys={past.doneKeys} doneEvents={past.doneEvents} annihilationDone={past.annihilationDone} onKeys={past.onKeys} onEvents={past.onEvents} onAnnihilation={past.onAnnihilation}
          imported={past.imported} cleared={past.cleared} layout="popup" />
      </ImportDialog>
    )}
  </ReadoutArm.Provider>;
}

PullsPage.restorePageProps = (props: PullsProps) => restoreBacklogPage(restoreSkinPage(props));

export const getStaticProps = withPageTransport(withContentPage<PullsProps>('/pulls', async () => {
  /* Every banner and outfit shop, over or not: what is still ahead is a question for
     the request (currentPullPlan in the finalize below), never for the export. */
  const scheduledBanners = getPullSchedule();
  /* One object for the schedule's `inBacklog` marks and the browser's backlog
     totals. The content export runs this against the release's data, so both
     arrive with the release in the page props and never from the app bundle. */
  const backlogSources = await readBundledBacklogSources();
  const skins = getAllSkins();
  const events = getAllEvents();
  const pointers = skinDynamicArt(await loadDynamicArtIndex(), skins);
  const skinCatalogue = pullSkinCatalogue(skins, skinReleaseDates(events, skins), pointers);
  const predicted = new Set(getEventCalendar().filter(event => event.isPredicted).map(event => event.name));
  const skinCollections = pullSkinCollections(events, skins, skinCatalogue, predicted);
  return { props: { ...await compileEventOrundum(scheduledBanners, events), scheduledEvents: await getPullEventSchedule(backlogSources), backlogSources, skinCatalogue, skinCollections, skinEventArt: skinShopEventArt(skinCollections, events), cnShopReview: compileShopReview(events, skins, skinCatalogue, predicted, pointers), scheduledBanners, bannerOdds: getBannerOdds(scheduledBanners) } };
}, { finalize: async ({ cnShopReview, ...released }, context) => {
  const active = applyShopReview(released.skinCatalogue, released.skinCollections, await liveShopReview(cnShopReview ?? null, released.skinCatalogue, context.revalidateReason));
  const grants = released.paidPacks === undefined || released.loginOrundum === undefined || released.eventRewardNotices === undefined
    ? await compatibleEventOrundum(released) : undefined;
  // A release from before the shops' posters has none: from the bundled event records, then.
  const updates = await compatiblePlannerRewards(released);
  const props = withLightRegionalTable({ ...grants, ...released, ...updates, skinEventArt: released.skinEventArt ?? skinShopEventArt(released.skinCollections, getCalendarEvents()), skinCatalogue: active.catalogue, skinCollections: await alignReleasedSkinCollections(released, active.collections) });
  const plan = currentPullPlan({
    ...props, scheduledBanners: fillCollabTicketsFromDeployment(props.scheduledBanners), scheduledEvents: fillRerunActivities(props.scheduledEvents),
  }, Date.now());
  const current = plannerSkinPageData(await withPullPlannerDynamicArt(plan));
  const table = (props as { __contentTables?: Record<string, RegionalSchedules> }).__contentTables?.['regional-schedules'];
  const [pools, recruitPool] = await Promise.all([certificatePools(current.scheduledBanners, current.bannerOdds, table, released), recruitmentCertificatePool()]);
  // A release exported before backlogSources joined the props. The first content
  // run after this deploy re-exports /pulls (the generator commit changes the
  // release fingerprint), and scripts/content/validate-release.mjs refuses a
  // release without it, so only an older published release can land here.
  if (!current.backlogSources) console.warn('[pulls] Content release predates backlogSources; using the bundled back catalogue.');
  const bundled = await readBundledBacklogSources();
  const backlog = current.backlogSources ? fillFromDeployment(current.backlogSources, bundled) : bundled;
  return { ...current, ...pools, recruitPool, backlogSources: backlogWithStageCosts(backlog, current.scheduledEvents) };
} }), props => packSkinPage(packBacklogPage(props), 'skinCatalogue', ['skinCatalogue']));
