import { eventOrundumExtras, loginOrundumByDate, selectEventRewardNotice, type EventRewardNotice, type LoginOrundum, type AnnouncedOrundum } from '@/lib/pulls/eventOrundum';
import { compileEventOrundum, compatibleEventOrundum } from '@/lib/pulls/eventOrundumServer';
import { applyShopReview, type ShopReviewCandidate } from '@/lib/skin-shop-review/model';
import { compileShopReview } from '@/lib/skin-shop-review/compile';
import { liveShopReview } from '@/lib/skin-shop-review/server';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import PageMeta from '@/components/layout/PageMeta';
import { ICONS } from '@/components/layout/NavIcons';
import { regionalPullBanners, regionalPullEvents, regionalSkinCollections, withAnnouncedSkinShops, withLightRegionalTable } from '@/lib/time/regional';
import { planningWindowEnd, planningDayEnd, planningDeadline } from '@/lib/pulls/planningWindows';
import { useReaderValue } from '@/lib/time/readerClock';
import { serverCalendarTime, serverOffsetLabel } from '@/lib/time/servers.mjs';
import NumberInput from '@/components/ui/NumberInput';
import InfoPopover from '@/components/ui/InfoPopover';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { withPullPlannerDynamicArt, loadDynamicArtIndex } from '@/lib/skins/dynamicArtFallback';
import { skinDynamicArt } from '@/lib/skins/dynamicArt';
import BannerPicker from '@/components/pulls/BannerPicker';
import PullBannerRow from '@/components/pulls/PullBannerRow';
import AvailablePullsDialog from '@/components/pulls/AvailablePullsDialog';
import PullResourceAmounts from '@/components/pulls/PullResourceAmounts';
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
import { withContentPage } from '@/lib/content/server';
import { ContentImg } from '@/components/content/ContentImage';
import { formatDayMonth, formatDayMonthYear, formatNumber, formatOneDecimal, pullTimingLabel } from '@/lib/pulls/format';
import { pullSkinCollections, skinReleaseDates, type SkinCollection } from '@/lib/pulls/skinCollections';
import { getBannerOdds } from '@/lib/pulls/bannerOdds';
import type { BannerOdds } from '@/lib/pulls/probability';
import { WISHING_WALL_LABELS, type WishingWallMode } from '@/lib/pulls/wishingWall';
import Link from 'next/link';
import type { GetStaticProps } from 'next';
import { fillRerunActivities, getPullEventSchedule, getPullSchedule } from '@/lib/pulls/schedule';
import { readBundledBacklogSources, fillCollabTicketsFromDeployment } from '@/lib/pulls/sources';
import { useRouter } from 'next/router';
import { getAllSkins } from '@/lib/skins/skins';
import StyledSelect from '@/components/ui/StyledSelect';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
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
import { availableBannerFreePulls, MAX_GOALS, PULL_PLAN_KEY, parsePullPlan, planBudgets, planHorizon, planNumber, validPlanDate, type BannerGoal, type SavedPullPlan } from '@/lib/pulls/plan';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import LockToggle from '@/components/ui/LockToggle';
import { useLock } from '@/lib/ui/useLock';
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
  return (
    <tr className={off ? 'muted' : undefined}>
      <th scope="row">{what}</th>
      <td>{off ? 'off' : how}</td>
      <td>{off ? '—' : formatOneDecimal(pulls)}</td>
    </tr>
  );
}

function RewardNoticeLink({ url, region }: { url: string; region?: string | null }) {
  return <a className="ghost btn-sm" href={url} target="_blank" rel="noreferrer">
    {region ? `Official ${region} notice` : 'Official notice'} <ExternalLinkIcon />
  </a>;
}

function LoginOrundumRow({ rewards, notices }: {
  rewards: readonly (LoginOrundum & { amount: number })[];
  notices?: Record<string, EventRewardNotice>;
}) {
  if (!rewards.length) return null;

  const events = new Map<string, { amount: number; estimated: number }>();
  let total = 0;
  for (const reward of rewards) {
    const event = events.get(reward.event) ?? { amount: 0, estimated: 0 };
    event.amount += reward.amount;
    if (reward.estimated) event.estimated += reward.amount;
    events.set(reward.event, event);
    total += reward.amount;
  }

  return <tr className={workspace.loginOrundum}>
    <td colSpan={3}>
      <details>
        <summary><span>Login Orundum</span><RewardAmount resource="orundum" amount={total} iconOnly /></summary>
        <ul className="reading-copy">
          {Array.from(events, ([name, reward]) => {
            const title = name.replace(/^\[[^\]]+\]\s*/, '');
            const notice = selectEventRewardNotice(notices?.[name], 'en');
            return <li key={name}>
              <span>
                <Link href={`/events/${encodeURIComponent(name)}#rewards/login-event`} prefetch={false}>{title}</Link>
                {reward.estimated > 0 && <small className="hint">{reward.estimated === reward.amount ? 'CN estimate' : `${formatNumber(reward.estimated)} from CN estimates`}</small>}
              </span>
              <RewardAmount resource="orundum" amount={reward.amount} iconOnly />
              {notice && <InfoPopover label={`Login reward notice for ${title}`}>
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

type PullsProps = { recruitPool?: CertificatePool; certPools?: Record<string, CertificatePool>; loginOrundum?: LoginOrundum[]; announcedOrundum?: AnnouncedOrundum[]; eventRewardNotices?: Record<string, EventRewardNotice>; cnShopReview?: ShopReviewCandidate | null; skinCollections: SkinCollection[]; bannerOdds: Record<string, BannerOdds>; scheduledEvents: PullEventReward[]; scheduledBanners: UpcomingBanner[]; skinCatalogue: PlannedSkin[]; backlogSources: BacklogSources };

export default function PullsPage({ scheduledEvents: globalEvents, scheduledBanners: globalBanners, skinCatalogue, skinCollections: globalCollections, bannerOdds, certPools, recruitPool, backlogSources, loginOrundum = [], announcedOrundum = [], eventRewardNotices }: PullsProps) {
  const discovery = usePageDiscovery();
  const headerLinks = [
    { href: '/reward-tracker', label: 'Reward tracker' },
    { href: '/skin-planner', label: 'Skin planner' },
  ].filter(link => pageIsDisclosed(link.href, discovery));
  const router = useRouter();
  const [incomeOpen, setIncomeOpen] = useState(false);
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
  const scheduledBanners = useMemo(() => regionalPullBanners(globalBanners, schedule, server), [globalBanners, schedule, server]);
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
  const [goals, setGoals] = useState<BannerGoal[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [saveBlocked, setSaveBlocked] = useState(false);
  const [saveStatus, setSaveStatus] = useState('Loading saved plan…');
  const [notice, setNotice] = useState('');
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
  const [monthlyCard, setMonthlyCard] = useState(false);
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

  /* `skins`: take the plan's outfits into the shared skin plan -- for an imported file, not for
     the copy this page saved, which the shared plan already holds and may have moved past. */
  const applyPlan = useCallback((plan: SavedPullPlan, skins: boolean) => {
    setYellowCerts(plan.yellowCerts ?? ''); setGreenCerts(plan.greenCerts ?? ''); setCertSpending(plan.certificateSpending ?? {}); setIncomeSettings(plan.incomeSettings ?? DEFAULT_INCOME_SETTINGS);
    setOrundum(plan.orundum); setOriginite(plan.originite); setPermits(plan.permits); setReservedOP(plan.reservedOP);
    setFollowBanners(plan.followBanners ?? false); setUntil(plan.until); setBannerName(plan.bannerName);
    monthlyCardChosen.current = true;
    setMonthlyCardUntil(plan.monthlyCardUntil ?? '');
    setCollectedEventPermits(plan.collectedEventPermits ?? {});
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
      const reason = error instanceof Error ? ` ${error.message}` : '';
      setSaveStatus(`Could not load your saved plan. It has not been overwritten.${reason}`);
    }
    setHydrated(true);
  }, [applyPlan]);

  useEffect(()=>{
    const receive=()=>{try{const raw=localStorage.getItem(PULL_PLAN_KEY);if(raw&&raw!==lastWrittenPlan.current)applyPlan(parsePullPlan(raw),false);}catch{setSaveStatus('Could not read the updated planner. Your current plan is unchanged.');}};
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
    /* The Past events ticks live in their own store (lib/pulls/pastProgress.ts), once: an
       account import claims thousands of rewards, more with every event the game adds, and
       a copy of them here outgrew what a plan may hold, so the page refused its own save. */
    monthlyCard, ...(cardExpiresAt ? { monthlyCardUntil: cardExpiresAt } : {}), collectedEventPermits, ...(eventPermitOwner ? { eventPermitOwner } : {}), includeBacklog, includeSkins, annihilationDone: false, doneEvents: [], doneKeys: [], clearedReruns: [...clearedReruns], future: {}, manualEventDate: '', goals, skinIds, wishingWallMode,
    ...(walletFrom ? { walletFrom } : {}),
  }), [orundum, originite, permits, reservedOP, until, followBanners, bannerName, yellowCerts, greenCerts, certSpending, incomeSettings, selectedOrundumExtras, monthlyCard, includeBacklog, includeSkins, clearedReruns, goals, skinIds, wishingWallMode, walletFrom, cardExpiresAt, collectedEventPermits, eventPermitOwner]);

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
      setSaveStatus('Saved on this device');
    } catch { setSaveStatus('Device storage is unavailable. Export your plan to keep a copy.'); }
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
  const totalWithShop = useCallback((when: Date, yellowPulls: number, greenOrundum: number, greenPermits: number) => {
    const inc = selectedIncome(now ? incomeBetween(now, when, server) : incomeBetween(new Date(0), new Date(0), server), incomeSettings);
    const mc = monthlyCardIncome(inc, now ? { from: now, to: when, expiresAt: cardExpiresAt } : undefined);
    const haul = bannerHaul(rewardEvents, when, rerunOptions);
    const login = now ? loginOrundumByDate(loginOrundum, now, when, claims, server) : [];
    const selectedExtras = extraRewards.filter(reward => reward.start <= +when && selectedOrundumExtras.includes(reward.id));
    const grants = [...login, ...selectedExtras].reduce((sum, reward) => sum + reward.amount, 0);
    const withExtras = {
      ...inc,
      orundum: inc.orundum + greenOrundum + (monthlyCard ? mc.orundum : 0) + haul.wishOrundum + grants,
    };
    const grossOP = inHand.originitePrime + haul.op
      + (monthlyCard ? mc.originitePrime : 0);
    const holdings: Holdings = {
      orundum: inHand.orundum,
      /* A future event's Originite is NOT in hand -- it does not exist until the
         event runs -- so it arrives here rather than in the holdings above. */
      originitePrime: opForPulls(Math.max(0, grossOP - reserve)),
      permits: inHand.permits + haul.permits + yellowPulls + greenPermits,
    };
    /* Banner-locked, so it belongs to the banner being ASKED about and to no
       other date: a limited banner passing in the meantime hands you pulls you
       can only spend on it, which are worth nothing to somebody saving for a
       later one. Kept out of `pullsFrom` and added at the end for the same
       reason permits are -- they are pulls, not currency. */
    const free = picked && now ? availableBannerFreePulls(picked, when, now, goals.find(g => g.banner === picked.name)?.ticketUsed) : 0;
    const p = pullsFrom(holdings, withExtras);
    const recurringHoldings = { orundum: readNumber(orundum), permits: readNumber(permits) + yellowPulls + greenPermits };
    const recurringOP = readNumber(originite) + (monthlyCard ? mc.originitePrime : 0);
    const recurringIncome = { ...inc, orundum: inc.orundum + greenOrundum + (monthlyCard ? mc.orundum : 0) };
    const recurringOnly = pullsFrom({ ...recurringHoldings, originitePrime: opForPulls(Math.max(0, recurringOP - reserve)) }, recurringIncome);
    /* The same two sums with nothing held back for the Skin wishlist: the Pull calculation row
       shows what you hold and gain in full, then takes the wishlist off as its own term. */
    const unreserved = pullsFrom({ ...holdings, originitePrime: opForPulls(grossOP) }, withExtras);
    const recurringUnreserved = pullsFrom({ ...recurringHoldings, originitePrime: opForPulls(recurringOP) }, recurringIncome);
    return {
      grossOP,
      recurringOnly: recurringOnly.pulls,
      recurringOnlyUnreserved: recurringUnreserved.pulls,
      pulls: { ...p, pulls: p.pulls + free },
      unreservedPulls: unreserved.pulls + free,
      free,
      income: inc,
      card: mc,
      certs: yellowPulls,
      haul, login, selectedExtras,
      resources: {
        held: { orundum: readNumber(orundum), originitePrime: readNumber(originite), permits: readNumber(permits) },
        income: { orundum: recurringIncome.orundum, originitePrime: monthlyCard ? mc.originitePrime : 0, permits: yellowPulls + greenPermits },
        rewards: { orundum: inHand.orundum - readNumber(orundum) + haul.wishOrundum + grants,
          originitePrime: inHand.originitePrime - readNumber(originite) + haul.op,
          permits: inHand.permits - readNumber(permits) + haul.permits },
      },
      arriving: withExtras.orundum,
    };
  }, [now, rewardEvents, picked, rerunOptions, monthlyCard, inHand.orundum, inHand.originitePrime,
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
  const projected = useMemo(() => now && certShopOn ? projectCertShops({
    goals,
    banners: scheduledBanners,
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
      const base = totalWithShop(when, extraPermits, extraOrundum, 0);
      return base.pulls.pulls - base.free;
    },
    owned: ownedPotentials,
    pools: certPools,
  }) : null, [
    now, certShopOn, goals, scheduledBanners, bannerOdds, server,
    incomeSettings.certificates, incomeSettings.greenCertificates,
    yellowCerts, greenCerts, yellowOptions, greenOptions, certSpending,
    recruitment, totalWithShop, ownedPotentials, certPools,
  ]);
  const yellowShopAt = useCallback((when: Date) => certificateSpending(
    now ?? when, when, readNumber(yellowCerts), certSpending, server,
    projected?.yellowCredits, projected?.recruitmentYellowAt, yellowOptions,
  ), [now, yellowCerts, certSpending, server, projected, yellowOptions]);
  const greenShopAt = useCallback((when: Date) => greenCertificateSpending(
    now ?? when, when, readNumber(greenCerts), greenOptions, server,
    projected?.greenCredits, projected?.recruitmentGreenAt,
  ), [now, greenCerts, greenOptions, server, projected]);
  const totalAt = useCallback((when: Date) => {
    const yellowShop = incomeSettings.certificates ? yellowShopAt(when) : null;
    const greenShop = incomeSettings.greenCertificates ? greenShopAt(when) : null;
    return {
      ...totalWithShop(when, yellowShop?.pulls ?? 0, greenShop?.orundum ?? 0, greenShop?.permits ?? 0),
      yellowShop,
      greenShop,
    };
  }, [totalWithShop, incomeSettings.certificates, incomeSettings.greenCertificates, yellowShopAt, greenShopAt]);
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
    if (!banner) { setNotice('This banner is not in the upcoming schedule. Use + Add banner to choose another.'); return; }
    addGoal(banner); setEditingBanner(banner.name);
  }, [hydrated, router.isReady, router.query.banner, now, banners, addGoal]);

  const monthlyEnd = new Date((now?.getTime() ?? 0) + 30 * DAY_MS);
  const monthlyBase = selectedIncome(incomeBetween(now ?? monthlyEnd, monthlyEnd, server), incomeSettings);
  const monthlyBonus = monthlyCardIncome(monthlyBase, now ? { from: now, to: monthlyEnd, expiresAt: cardExpiresAt } : undefined);
  const monthlyGreen = incomeSettings.greenCertificates ? greenShopAt(monthlyEnd) : null;
  const monthlyYellow = incomeSettings.certificates ? yellowShopAt(monthlyEnd).pulls : 0;
  const monthlyIncome = (monthlyBase.orundum + (monthlyGreen?.orundum ?? 0) + (monthlyCard ? monthlyBonus.orundum + opForPulls(monthlyBonus.originitePrime) * ORUNDUM_PER_ORIGINITE : 0)) / ORUNDUM_PER_PULL + (monthlyGreen?.permits ?? 0) + monthlyYellow;
  return <>
    <PageMeta title="Pull Planner" description="Plan your Arknights pulls: Orundum, Originite Prime and permits over time, against the banners ahead." path="/pulls" />
    {/* The site's page header, outside <main> like every page's: it was a 34px
        sentence-case h1 inside main, 12px from the edge on a phone. The shared Import / export
        action opens over this page (components/account/DataLink). */}
    <PageHeader
      eyebrow="Rhodes Island // Headhunting Budget"
      title="Pull Planner"
      sub={server === 'en' ? undefined : <>Income follows your {server.toUpperCase()} account ({serverOffsetLabel(server)}). Banner and event schedules follow your account server.</>}
      actions={<>
        <DataLink />
        {headerLinks.map(link => (
          <Link key={link.href} prefetch={false} href={link.href} className="ghost btn-sm">{link.label}</Link>
        ))}
      </>}
    />
    <main className={`pulls-page ${workspace.page}`}>
      {notice && <p role="status">{notice}</p>}
      {(saveBlocked || saveStatus.startsWith('Device storage')) && <p role="alert" className="pulls-plan-warning">{saveStatus}</p>}
      <div className={workspace.sections}>
      <section className={`op-section ${workspace.overview}`} aria-labelledby="pull-resources-heading">
        <h2 id="pull-resources-heading" className={workspace.resourceHeading}>Resources &amp; income</h2>
        <div className={workspace.wallet}>
          <Field label="Orundum" unit="" icon="/material-icons/Orundum.webp" value={orundum} onChange={setOrundum} readOnly={walletLocked} />
          <Field label="Originite Prime" unit="" icon="/material-icons/Originite%20Prime.webp" value={originite} onChange={setOriginite} readOnly={walletLocked} />
          <Field label="Permits" unit="" icon="/material-icons/Headhunting%20Permit.webp" value={permits} onChange={setPermits} readOnly={walletLocked} />
          <Field label="Yellow certs" unit="" icon="/material-icons/Distinction%20Certificate.webp" value={yellowCerts} onChange={setYellowCerts} readOnly={walletLocked} />
          <div className={workspace.walletLock}><LockToggle what="Resources" locked={walletLocked} onChange={setWalletLocked} /></div>
          {account?.wallet && walletFrom === account.importedAt
            ? <p className={`hint ${workspace.walletNote}`}>Filled from your account, imported {formatDayMonthYear(account.importedAt.slice(0, 10))}. Edit them as you spend; use Import / export to refresh them.</p>
            : account && !account.wallet && <div className={workspace.walletNote}><DataLink /></div>}
        </div>
        {skinBudget.missing.length > 0 && <p className="pulls-plan-warning">Some selected skins have missing prices. Review your wishlist.</p>}
        <div className={workspace.incomeRow}>
            {/* Six settings, each a real checkbox (.check): #64 had made them highlighted
                .tgl buttons, and the maintainer asked for the checkboxes back. */}
            <div className="pulls-recurring-grid" role="group" aria-label="Recurring income">{([['daily', 'Daily missions', `${DAILY_ORUNDUM} / day`], ['weekly', 'Weekly missions', `${WEEKLY_ORUNDUM} / week`], ['annihilation', 'Annihilation', `${ANNIHILATION_WEEKLY_ORUNDUM} / week`]] as const).map(([key, label, rate]) => <label key={key} className="check" title={rate}><input type="checkbox" checked={!!incomeSettings[key]} onChange={event => setIncomeSettings(previous => ({ ...previous, [key]: event.target.checked }))} />{label}</label>)}<label className="check" title="Distinction (Yellow) and Commendation (Green) monthly certificate shops"><input type="checkbox" checked={certShopOn} onChange={event => {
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
            }} />Cert shop</label><label className="check"><input type="checkbox" checked={monthlyCard} onChange={e => { monthlyCardChosen.current = true; setMonthlyCard(e.target.checked); }} />Monthly card</label><label className="check" title="Originite Prime counts towards pulls at 180 Orundum each: what you hold, the monthly card's, events' and the back catalogue's"><input type="checkbox" checked={useOP} onChange={event => setIncomeSettings(previous => ({ ...previous, originite: event.target.checked }))} />Use OP for pulls</label></div>
<div className={workspace.rate}><strong>{formatOneDecimal(monthlyIncome)}</strong><span>pulls / 30 days</span></div></div>
        <div className={workspace.utilities}>
          <button type="button" id="tab-income" aria-haspopup="dialog" onClick={() => setIncomeOpen(true)}><span>Income</span><span aria-hidden="true">+</span></button>
          {/* One frame, "PAST EVENTS  [ ] Include  +" (the maintainer, 2026-09-27): the
              disclosure button is the frame -- it paints the box like its two siblings and
              is the hit area everywhere but the setting -- and the checkbox is its SIBLING
              laid over it, never inside it (a <button> may not hold an input, and the
              accessibility tree flattens one that does). */}
          <div className={workspace.pastUtility}>
            <button type="button" id="tab-past" aria-haspopup="dialog" onClick={() => setPastOpen(true)}><span>Past events</span><span aria-hidden="true">+</span></button>
            <IncludePastCheckbox checked={includeBacklog} onChange={setIncludeBacklog} />
          </div>
          {/* The same frame as Past events: the wishlist's own Include, whether its OP is held
              back from the pulls and the banner budgets. */}
          <div className={workspace.pastUtility}>
            <button type="button" id="tab-skins" aria-haspopup="dialog" onClick={() => setSkinsOpen(true)}><span>Skin wishlist <b>{skinIds.length}</b> <small>{includeSkins ? `${skinBudget.reserved} OP reserved` : 'Not counted'}</small></span><span aria-hidden="true">+</span></button>
            <IncludeSkinsCheckbox checked={includeSkins} onChange={setIncludeSkins} />
          </div>
        </div>
      </section>
      <section className={`op-section ${workspace.forecast}`} aria-label="Pull calculation">
        <div className={workspace.calculationHeading}><h2>Pull calculation</h2><label className="check"><input type="checkbox" checked={followBanners} onChange={e => setFollowBanners(e.target.checked)} />Follow last banner</label><div className={workspace.forecastDate}><label htmlFor="pull-calculation-date">Until</label><input id="pull-calculation-date" type="date" value={until} onChange={e => {if (e.target.value && !validPlanDate(e.target.value)) return; setFollowBanners(false); setUntil(e.target.value); setBannerName('');}} /></div></div>
        <p className="hint">{picked ? `${picked.name} · ${until === picked.end ? 'through banner close' : 'through the selected day'}` : followBanners ? 'Next 30 days · add a banner to follow its spending date' : 'Custom date · through the end of the selected server day'}. Banner rows use their own closing deadlines.</p>
        {certShopOn && now && shopThrough && (
          <CertShopPanel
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

        <dl className={workspace.fiveTerms}>
          <div><dt>Available now</dt><dd>{availableNow}</dd></div>
          <div><dt>Income</dt><dd><span aria-hidden="true">+</span>{recurringGained}</dd></div>
          <div><dt>{includeBacklog ? 'Event & past rewards' : 'Event rewards'}</dt><dd><span aria-hidden="true">+</span>{rewardGained}</dd></div>
          {/* Always shown, "− 0" too, so the row reads the same whatever the wishlist holds; with
              "Use OP for pulls" off it is 0, as the wishlist only ever reserved OP. */}
          <div><dt>Skin planner</dt><dd><span aria-hidden="true">−</span>{Math.max(0, skinPlannerHeld)}</dd></div>
          <div className={workspace.forecastTotal}><dt>Before spending</dt><dd><span aria-hidden="true">=</span>{forecastSavings}<small> pulls</small></dd></div>
        </dl>
      </section>
      <section className={`op-section ${workspace.plan}`} aria-label="Your banner plan">
        <div className={workspace.planHeading}><h2>Your banners <span>{goals.length}</span></h2><button className={`primary btn-sm ${workspace.add}`} type="button" aria-haspopup="dialog" onClick={() => setChoosingBanner(true)}>+ Add banner</button></div>
        <div className={workspace.columns}><span>Operators / banner</span><span>Until</span><span>Pulls</span><span>Available</span><span>All goals</span><span>Left</span><span /></div>
        {budgetRows.map(row => <PullBannerRow key={row.goal.banner} row={row} rules={bannerOdds[row.goal.banner]} expanded={editingBanner===row.goal.banner} onExpand={() => setEditingBanner(editingBanner===row.goal.banner ? null : row.goal.banner)} onAvailable={() => setAvailableBanner(row.goal.banner)} onChange={goal=>setGoals(prev=>prev.map(g=>g.banner===goal.banner?goal:g))} onRemove={()=>setGoals(prev=>prev.filter(g=>g.banner!==row.goal.banner))} />)}
        {!goals.length && <div className={workspace.empty}>Add a banner to start planning.</div>}
        <footer className={workspace.planFooter}><span>{!goals.length ? 'No planned spending' : totalShortfall ? 'Budget needs attention' : 'Budgets covered'}<small>Through {planThrough ? formatDayMonthYear(planThrough) : 'today'}{goals.length > 1 ? ', the last banner' : ''}</small></span><span>Savings after your plan <strong className={savingsAfterPlan < 0 ? workspace.negative : ''}>{savingsAfterPlan}<small> pulls</small></strong></span></footer>
        {/* Whether the Skin wishlist eats into these budgets, in so many words: its OP comes off
            every forecast while its Include is on (the Skin wishlist frame above). */}
        {skinBudget.reserved > 0 && (
          <p className={`hint ${workspace.planNote}`}>
            {includeSkins
              ? <>Your skin wishlist holds back up to {formatNumber(skinBudget.reserved)} OP from these budgets (as much of it as you will have by each date). Untick Include on the Skin wishlist to spend it on banners instead.</>
              : <>Your skin wishlist ({formatNumber(skinBudget.reserved)} OP) is not counted: these budgets can spend that OP. Tick Include on the Skin wishlist to hold it back.</>}
          </p>
        )}
      </section>
      </div>
    </main>
    {availableRow && availableAt && <AvailablePullsDialog row={availableRow} holdings={availableNow}
      income={availableAt.recurringOnlyUnreserved - availableNow}
      rewards={availableAt.unreservedPulls - availableAt.free - availableAt.recurringOnlyUnreserved}
      reserved={availableAt.unreservedPulls - availableAt.pulls.pulls}
      resources={availableAt.resources} reservedOP={reserve} useOP={useOP}
      stageClearOP={availableAt.haul.op} hasPastClears={availableAt.haul.skipped.length > 0}
      includePast={includeBacklog} onClose={() => setAvailableBanner(null)} />}
    {incomeOpen && (
      <ImportDialog title="Income" className="pulls-income-dialog" onClose={() => setIncomeOpen(false)} actions={
        <InfoPopover label="How income is counted">
          <p>Recurring income starts at the next reset. Add anything you collect today to your balance.</p>
          <p>Tick a rerun if you can redeem all its Intelligence Certificate Orundum. Untick a reward once it’s in your balance.</p>
          <p>Account imports fill in collected shop permits. Enter any purchases the import missed, so only the remaining permits count.</p>
          {monthlyCard && !cardExpiresAt && <p>Import an active monthly card to include future renewals.</p>}
        </InfoPopover>
      }>
        <div className="pulls-income-body">
            <div className="pulls-target-row"><StyledSelect<DetailOption> label="Forecast banner" menuMinWidth={320} value={bannerName} onChange={name => { setFollowBanners(false); setBannerName(name); const banner = banners.find(b => b.name === name); if (banner) setUntil(banner.end); }}
            renderOption={option => <DetailOptionContent option={option} />} renderValue={option => <DetailOptionContent option={option} compact />}
            options={[{ value: '', label: 'Choose a banner…' }, ...banners.map((b): DetailOption => {
              const rateUp = bannerOdds[b.name]?.operators.filter(operator => operator.kind === 'featured') ?? [];
              const dateLabel = (date: string, year: boolean) => (year ? formatDayMonthYear(date) : formatDayMonth(date));
              return { value: b.name, label: (rateUp.length ? rateUp.map(operator => operator.name) : b.sixStars).join(' · ') || b.name,
                detail: b.name.replace(/^\[[^\]]*\]\s*/, ''),
                meta: `${dateLabel(b.start, b.start.slice(0, 4) !== b.end.slice(0, 4))} – ${dateLabel(b.end, true)}`,
                portraits: rateUp.filter(operator => operator.icon).map(operator => ({ name: operator.name, src: operator.icon! })) };
            })]} />
            <input id="forecast-date" type="date" className="pulls-date" aria-label="Forecast date" max="2099-12-31" value={until} min={now?.toISOString().slice(0, 10)} onChange={e => { if (e.target.value && !validPlanDate(e.target.value)) return; setFollowBanners(false); setUntil(e.target.value); setBannerName(''); }} />
            <div className="pulls-day-options" role="group" aria-label="Forecast day">{(['start', 'end'] as const).map(day => <button type="button" key={day} className="filter-chip" disabled={!picked} aria-pressed={!!picked && until === picked[day]} onClick={() => { if (picked) { setFollowBanners(false); setUntil(picked[day]); } }}>{day === 'start' ? 'First day' : 'Last day'}</button>)}</div>
          </div>
          {picked && <div className="pulls-target-preview">
            {picked.image ? <ContentImg src={picked.image} alt="" /> : <span className="pulls-target-preview-art" aria-hidden="true" />}<span><b>{picked.sixStars.join(' · ') || picked.name}</b><small>{[`${picked.start} – ${picked.end}`, pullTimingLabel(picked, true), until === picked.end && 'through banner close'].filter(Boolean).join(' · ')}</small></span></div>}
          {extraRewards.length > 0 && <section className={workspace.incomeOptions} aria-labelledby="pull-orundum-extras">
            <h3 id="pull-orundum-extras">Optional Orundum</h3>
            <ul className={workspace.optionalRewards}>
              {extraRewards.map(reward => <li key={reward.id}>
                <label className={`check ${workspace.rewardOption}`}>
                  <input type="checkbox" checked={selectedOrundumExtras.includes(reward.id)}
                    onChange={e => setSelectedOrundumExtras(ids => e.target.checked ? [...ids, reward.id] : ids.filter(id => id !== reward.id))} />
                  <span className={workspace.rewardIcon} aria-hidden="true">{reward.kind === 'rerun' ? <IntelligenceCertificateIcon /> : ICONS[reward.kind === 'questionnaire' ? 'polls' : 'changelog']}</span>
                  <span className={workspace.rewardTitle}>{reward.title}</span>
                  <RewardAmount resource="orundum" amount={reward.amount} iconOnly />
                </label>
                <InfoPopover label={`Eligibility and notice for ${reward.title}`}>
                  <p>{reward.eligibility}</p>
                  {reward.source && <RewardNoticeLink url={reward.source} region={reward.sourceRegion} />}
                </InfoPopover>
              </li>)}
            </ul>
          </section>}
          {openEventShops.length > 0 && <section className={workspace.incomeOptions} aria-labelledby="pull-collected-permits">
            <h3 id="pull-collected-permits">Collected event permits</h3>
            <div className={workspace.eventPermits}>{openEventShops.map(event => {
              const key = event.cnAct ?? event.name;
              const maxPermits = eventShopPermits(event);
              const imported = account?.eventPermits?.[key] !== undefined && collectedEventPermits[key] === account.eventPermits[key];
              return <label key={key}>
                <span>{(event.event ?? event.name).replace(/^\[[^\]]*\]\s*/, '')}<small className="hint">Shop closes {formatDayMonthYear((event.shopEndAt ?? event.end).slice(0, 10))}{imported && ' · imported purchases'}</small></span>
                <span className={workspace.permitCount}>
                  <NumberInput className="number-input" min="0" max={maxPermits} step="1" aria-label={`Collected permits ${event.name}`} value={collectedEventPermits[key] ?? 0} onChange={e => setCollectedEventPermits(value => ({ ...value, [key]: Math.max(0, Math.min(maxPermits, Math.floor(Number(e.target.value) || 0))) }))} />
                  <span aria-hidden="true">/</span><RewardAmount resource="permits" amount={maxPermits} iconOnly />
                </span>
              </label>;
            })}</div>
          </section>}
          {/* The condensed report (the maintainer, 2026-10-02): every source on one line, with
              its working and what it is worth in pulls, then the two figures the forecast
              adds. Off sources stay listed, muted, so the list reads the same every time. */}
          <table className="pulls-report">
            <thead><tr><th scope="col">Source</th><th scope="col">Working</th><th scope="col">Pulls</th></tr></thead>
            <tbody>
              <ReportRow what="Daily missions" how={`${income.days} resets × ${DAILY_ORUNDUM} Orundum`} pulls={income.daily / ORUNDUM_PER_PULL} off={!incomeSettings.daily} />
              <ReportRow what="Weekly missions" how={`${income.weeks} resets × ${WEEKLY_ORUNDUM} Orundum`} pulls={income.weekly / ORUNDUM_PER_PULL} off={!incomeSettings.weekly} />
              <ReportRow what="Annihilation" how={`${income.weeks} weeks × ${ANNIHILATION_WEEKLY_ORUNDUM} Orundum`} pulls={income.annihilation / ORUNDUM_PER_PULL} off={!incomeSettings.annihilation} />
              <ReportRow what="Monthly card" how={<>
                {`${income.days} sign-ins × ${MONTHLY_CARD_DAILY_ORUNDUM} Orundum · ${card.cards} future renewals × ${MONTHLY_CARD_ORIGINITE} OP`}
                {cardExpiresAt && <small className={`hint ${workspace.renewalDate}`}>Renewals follow the imported expiry ({formatDayMonthYear(cardExpiresAt.slice(0, 10))}).</small>}
              </>} pulls={monthlyCard ? (card.orundum + opForPulls(card.originitePrime) * ORUNDUM_PER_ORIGINITE) / ORUNDUM_PER_PULL : 0} off={!monthlyCard} />
              <ReportRow
                what="Green cert shop"
                how={at?.greenShop
                  ? at.greenShop.pulls > 0
                    ? `${formatNumber(at.greenShop.orundum)} Orundum + ${at.greenShop.permits} permits · ${formatNumber(at.greenShop.spent)} certs spent`
                    : `0 pulls · ${formatNumber(at.greenShop.left)} certs left`
                  : 'off'}
                pulls={at?.greenShop ? at.greenShop.orundum / ORUNDUM_PER_PULL + at.greenShop.permits : 0}
                off={!incomeSettings.greenCertificates}
              />
              <ReportRow
                what="Yellow cert shop"
                how={at?.yellowShop
                  ? `${formatNumber(at.yellowShop.spent)} certs spent · ${formatNumber(at.yellowShop.left)} left (${yellowOptions.mode === 'manual' ? 'manual' : 'wait for 258'})`
                  : 'off'}
                pulls={at?.yellowShop?.pulls ?? 0}
                off={!incomeSettings.certificates}
              />
              <tr className="pulls-report-sum"><th scope="row">Income</th><td>in whole pulls, with what you hold</td><td>{recurringGained}</td></tr>
            </tbody>
            <tbody>
              <tr className="pulls-report-group"><th scope="rowgroup" colSpan={3}>Event rewards <span className="hint">by {until || 'the date'}</span></th></tr>
              {haul.counted.map((b) => {
                const cleared = eventWasCleared(b, clearedAll);
                const fromTicks = tickedReruns.has(b.name);
                const name = (b.event ?? b.name).replace(/^\[[^\]]*\]\s*/, '');
                return (
                  <tr key={b.name} className={cleared ? 'muted' : undefined}>
                    <th scope="row">{name}</th>
                    <td>ends {b.end}{b.opSource === 'median' ? ' · estimated' : ''}{b.rerun && b.op > 0 && <label className="check pulls-tick" title={fromTicks ? 'Cleared on your account: you hold the event\'s medal or its operator, its stages are cleared in your import, or it is ticked in the Reward Tracker' : undefined}>
                      <input type="checkbox" checked={cleared} disabled={fromTicks} aria-label={`Already cleared ${name}`}
                        onChange={() => setClearedReruns(previous => {
                          const next = new Set(previous);
                          if (eventWasCleared(b, next)) [b.name, ...(b.legacyNames ?? [])].forEach(n => next.delete(n));
                          else next.add(b.name);
                          return next;
                        })} />
                      Already cleared
                    </label>}</td>
                    <td><span className="pulls-report-amounts">
                      <span className={useOP ? undefined : 'pulls-report-uncounted'} title={useOP ? undefined : 'Not counted: Use OP for pulls is off'}><RewardAmount resource="op" amount={cleared ? 0 : b.op} /></span>
                      {eventShopPermits(b) > 0 ? <RewardAmount resource="permits" amount={remainingEventPermits(b, collectedEventPermits)} /> : <span aria-hidden="true" />}
                    </span></td>
                  </tr>
                );
              })}
              {haul.skipped.map((b) => (
                <tr key={b.name}><th scope="row">{(b.event ?? b.name).replace(/^\[[^\]]*\]\s*/, '')}</th><td /><td><RewardAmount resource="permits" amount={remainingEventPermits(b, collectedEventPermits)} /></td></tr>
              ))}
              {haul.counted.length === 0 && haul.skipped.length === 0 && <tr className="muted"><td colSpan={3}>No events end before this date.</td></tr>}
              <tr>
                <th scope="row">Wishing Wall</th>
                <td>
                  <div className="pulls-wish-options" role="radiogroup" aria-label="Wishing Wall">
                    {(['minimum', 'average', 'lucky'] as const).map(mode => <label key={mode} className={`pulls-wish-option${wishingWallMode === mode ? ' on' : ''}`} title={mode === 'minimum' ? '200/day · 2,800 over 14 days' : mode === 'average' ? '≈584/day · ≈8,170 over 14 days' : '800/day · 11,200 over 14 days'}>
                      <input type="radio" name="wishing-wall" value={mode} checked={wishingWallMode === mode} onChange={() => setWishingWallMode(mode)} />
                      <span><b>{WISHING_WALL_LABELS[mode]}</b></span>
                    </label>)}
                  </div>
                  {haul.wishOrundum > 0 && <span className="hint"> {haul.wishWalls.reduce((n, b) => n + b.wishDays, 0)} days</span>}
                </td>
                <td>{formatOneDecimal(haul.wishOrundum / ORUNDUM_PER_PULL)}</td>
              </tr>
              {at && <LoginOrundumRow rewards={at.login} notices={eventRewardNotices} />}
              {at?.selectedExtras.map(reward => <ReportRow key={reward.id} what={reward.title}
                how={<span className={workspace.rewardSource}>{reward.kind === 'rerun' && <span title="Intelligence Certificate shop"><IntelligenceCertificateIcon /><span className="visually-hidden">Intelligence Certificate shop</span></span>}
                  <RewardAmount resource="orundum" amount={reward.amount} /></span>} pulls={reward.amount / ORUNDUM_PER_PULL} off={false} />)}
              <tr className="pulls-report-sum"><th scope="row">{includeBacklog ? 'Event & past rewards' : 'Event rewards'}</th><td>{at && <PullResourceAmounts amounts={at.resources.rewards} useOP={useOP} />}<span>In whole pulls{!useOP ? '; OP conversion off' : ''}</span></td><td>{rewardGained}</td></tr>
            </tbody>
          </table>
        </div>
      </ImportDialog>
    )}
    {/* The banner picker opens over the page like Income and the Skin wishlist; adding a banner
        leaves it open, so several can be added in one go. */}
    {choosingBanner && (
      <ImportDialog title="Add banner" className="pulls-banner-dialog" onClose={() => setChoosingBanner(false)}>
        <BannerPicker banners={banners} selected={goals.map(goal => goal.banner)} odds={bannerOdds} onAdd={addGoal} />
      </ImportDialog>
    )}
    {skinsOpen && (
      <ImportDialog title="Skin wishlist" className="pulls-skins-dialog" onClose={() => setSkinsOpen(false)}>
        <div id="panel-skins" className="pulls-skins-body">
            {/* The Skin Planner's own view, with this plan's OP set against it. */}
          <div className="pulls-panel-head"><p className="hint">The same plan as the <Link prefetch={false} href="/skin-planner">Skin Planner</Link>: a change here shows there, and the other way round.</p><SkinsHelp /></div>
          <SkinPlanner collections={skinCollections} today={now ? serverCalendarTime(now, server).toISOString().slice(0, 10) : null} now={now?.getTime()} catalogue={skinCatalogue} ids={skinIds} onChange={setSkinIds} owned={ownedSkins}
            budget={{ heldOP: held.originitePrime, extraOP: readNumber(reservedOP), forecastOP: (date) => totalAt(new Date(planningDayEnd(date, server) - 1)).grossOP,
              extraField: <Field label="Extra OP reserve" unit="OP" value={reservedOP} onChange={setReservedOP} /> }} />
        </div>
      </ImportDialog>
    )}
    {pastOpen && (
      <ImportDialog title="Past events" className="pulls-past-dialog" onClose={() => setPastOpen(false)}>
        <PastRewards backlog={past.counting} dropped={past.dropped} doneKeys={past.doneKeys} doneEvents={past.doneEvents} annihilationDone={past.annihilationDone} onKeys={past.onKeys} onEvents={past.onEvents} onAnnihilation={past.onAnnihilation}
          imported={past.imported} cleared={past.cleared} layout="popup" />
      </ImportDialog>
    )}
  </>;
}

export const getStaticProps: GetStaticProps<PullsProps> = withContentPage<PullsProps>('/pulls', async () => {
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
  return { props: { ...await compileEventOrundum(events), scheduledEvents: getPullEventSchedule(backlogSources), backlogSources, skinCatalogue, skinCollections, cnShopReview: compileShopReview(events, skins, skinCatalogue, predicted, pointers), scheduledBanners, bannerOdds: getBannerOdds(scheduledBanners) } };
}, { finalize: async ({ cnShopReview, ...released }) => {
  const active = applyShopReview(released.skinCatalogue, released.skinCollections, await liveShopReview(cnShopReview ?? null, released.skinCatalogue));
  const grants = released.loginOrundum === undefined || released.eventRewardNotices === undefined
    ? await compatibleEventOrundum() : undefined;
  const props = withLightRegionalTable({ ...grants, ...released, skinCatalogue: active.catalogue, skinCollections: active.collections });
  const current = await withPullPlannerDynamicArt(currentPullPlan({ ...props, scheduledBanners: fillCollabTicketsFromDeployment(props.scheduledBanners), scheduledEvents: fillRerunActivities(props.scheduledEvents) }, Date.now()));
  const [certPools, recruitPool] = await Promise.all([certificatePools(current.scheduledBanners), recruitmentCertificatePool()]);
  if (current.backlogSources) return { ...current, certPools, recruitPool, backlogSources: fillFromDeployment(current.backlogSources, await readBundledBacklogSources()) };
  // A release exported before backlogSources joined the props. The first content
  // run after this deploy re-exports /pulls (the generator commit changes the
  // release fingerprint), and scripts/content/validate-release.mjs refuses a
  // release without it, so only an older published release can land here.
  console.warn('[pulls] Content release predates backlogSources; using the bundled back catalogue.');
  return { ...current, certPools, recruitPool, backlogSources: await readBundledBacklogSources() };
} });
