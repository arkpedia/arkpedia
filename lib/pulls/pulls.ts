import { planningWindowEnd } from './planningWindows';
import { toServerTime, parseInstant, type GameServer } from '@/lib/time/servers.mjs';
import { freeRewardTotals, type FreeReward } from './freeRewards';
import { getAnnihilationNextEnd, getNextDailyReset } from '@/lib/schedule/opsSchedules';
import { wishingWallOrundum, type WishingWallMode } from './wishingWall';
import type { StageKind } from './stageKinds';
import type { ReleaseTiming } from '@/lib/time/releaseTiming';

/**
 * How many pulls a player can have by a given date.
 *
 * Two halves, answering different questions:
 *
 *   ONE-TIME    what is still lying on the floor -- an Originite Prime for
 *               every stage never cleared, and the Orundum in every
 *               Annihilation kill ladder never broken. A new account's whole
 *               back catalogue. From data/pull-sources.json, derived by
 *               scripts/build-pull-sources.ts out of the site's own stage
 *               records and the upstream campaign table, and read through
 *               lib/pulls/sources.ts on the server only: the browser gets the
 *               release's copy as page props (BacklogSources).
 *   RECURRING   what arrives between now and the banner: the daily mission,
 *               the weekly mission, and the Annihilation farm.
 *
 * EVERY CONSTANT SAYS WHERE IT CAME FROM, because half of them are not in the
 * gamedata at all. The daily and weekly figures were read out of `mission_table`.
 * The pull price, the Originite exchange and the certificate shop are
 * server-side -- `gacha_table` prices nothing and `shop_client_table` carries no
 * certificate prices -- so they come from the user, who plays the game. Do not
 * "correct" one of those from memory; check it in game, the way it was got.
 *
 * Deliberately standalone (lib/pulls, not lib/planner): the level-up planner is
 * being rewritten on its own branch, and a pull calculator that imports none of
 * it can be dropped into either version of the page.
 */

/** 600 Orundum a pull. From the user; no client table prices a pull. */
export const ORUNDUM_PER_PULL = 600;

/** 1 Originite Prime buys 180 Orundum. From the user; the `180` in gacha_table
 *  is a recruitment timer and nothing to do with this. */
export const ORUNDUM_PER_ORIGINITE = 180;

/**
 * The certificate shop as a month's allowance: 258 Distinction Certificates for
 * 38 pulls, refreshing monthly. From the user -- shop_client_table ships no
 * certificate prices.
 *
 * Held as the PAIR rather than as a rate, because the cap and the price are two
 * different facts, and dividing them into "6.8 certs a pull" loses the one that
 * bites: a reader sitting on 5,000 certificates still gets 38 pulls this month.
 */
export const CERT_MONTHLY_PULLS = 38;
export const CERT_MONTHLY_COST = 258;

/** 100 a day. mission_table.periodicalRewards -- 28 `reward_daily_*` entries,
 *  every one of them 100. */
export const DAILY_ORUNDUM = 100;

/** 500 a week. mission_table.weeklyRewards.reward_weekly_309, the live one. */
export const WEEKLY_ORUNDUM = 500;

/**
 * 1800 a week from Annihilation, from the user -- and worth writing down why
 * the table seems to disagree. campaign_table's break ladders are the ONE-TIME
 * first-clear rewards (1500 on the older rotating maps, 2300 on the newer four)
 * and the three permanent maps pay none at all. The recurring farm is a
 * separate weekly cap the client data does not carry. Both are used here: the
 * ladders as one-time income, this as weekly.
 */
export const ANNIHILATION_WEEKLY_ORUNDUM = 1800;

/** What the back catalogue is worth, if none of it has been collected yet. */
/**
 * The monthly card.
 *
 * The daily payout is read from the game: `checkin_table.monthlySubItem`, the
 * live group `mCard_1_2`, pays item 4003 (Orundum) x200 at each daily sign-in.
 * So it follows the SAME daily reset the daily mission does, and is counted the
 * same way rather than multiplied out by calendar days.
 *
 * The 6 Originite Prime for buying one is not in any client table -- the
 * purchase itself happens server-side, and `shop_client_table` names the good
 * (`GP_mCard_1`) without its contents. arknights.wiki.gg's Originite Prime page
 * states it: "The Monthly Card awards Originite Prime x6 in every purchase."
 */
export const MONTHLY_CARD_DAILY_ORUNDUM = 200;
export const MONTHLY_CARD_ORIGINITE = 6;
export const MONTHLY_CARD_DAYS = 30;

export interface MonthlyCard {
  cards: number;
  orundum: number;
  originitePrime: number;
}

/** Global supplies finite coverage, including zero. Other servers can model a
 * continued subscription with renewals anchored to an imported expiry. */
export function monthlyCardIncome(income: Income, window?: { from: Date; to: Date; expiresAt?: string | null; coveredDays?: number; skipDays?: number }): MonthlyCard {
  // Purchase OP is already in packIncome. Skipping owned sign-ins never moves
  // the planned extension forward or frees space under the purchase cap.
  if (window?.coveredDays !== undefined) {
    const days = Math.max(0, Math.min(income.days, window.coveredDays) - (window.skipDays ?? 0));
    return { cards: 0, orundum: days * MONTHLY_CARD_DAILY_ORUNDUM, originitePrime: 0 };
  }
  const expiry = parseInstant(window?.expiresAt)?.getTime();
  let cards = 0;
  if (window && expiry !== undefined && window.to > window.from) {
    const period = MONTHLY_CARD_DAYS * 86_400_000;
    const first = Math.max(0, Math.floor((window.from.getTime() - expiry) / period) + 1);
    const last = Math.floor((window.to.getTime() - expiry) / period);
    cards = Math.max(0, last - first + 1);
  }
  return { cards, orundum: income.days * MONTHLY_CARD_DAILY_ORUNDUM, originitePrime: cards * MONTHLY_CARD_ORIGINITE };
}

export interface Chapter {
  id: string;
  /** "Episode 11", or "Prologue". */
  label: string;
  /** The episode's own title, which is the half a reader recognises. */
  name: string;
  op: number;
  /** Its Originite Prime stages, by the game's stage id: what an import's cleared counts against. */
  stages: string[];
  /** Each of those stages as the game names it ("TR-S-1", "0-1 CM"), in the same order. */
  stageCodes: string[];
  /** Each of those stages' kinds of hard (lib/pulls/stageKinds.ts), in the same order. */
  stageKinds: StageKind[][];
}

export interface PastEvent {
  id: string; name: string; type: string; kind: string; rerun: boolean;
  /** Whether the event has a token shop, and so stocks permits. */
  hasShop: boolean;
  /** In Record Restoration, or running right now -- i.e. you can still go and
   *  clear it. An event that has been and gone is not a pool to draw on. */
  playable: boolean;
  op: number;
  stages: string[];
  stageCodes: string[];
  stageKinds: StageKind[][];
  /** When it opened on Global, as a day ("" when unknown): the order events are listed in. */
  start: string;
}

/** One first clear the reader can tick off: a resource stage or an Annihilation map. A
 *  permanent Annihilation pays no Orundum (amount 0) but Distinction Certificates (`certs`). */
export interface FirstClear { id: string; name: string; amount: number; certs?: number; operatorId?: string; unlock?: { elite: number; level: number } }

/**
 * The back catalogue, as the page's content release has it.
 *
 * A required argument rather than a module constant, because the constant was
 * the bug: compiled into the browser bundle, it froze the playable events at the
 * last deploy while the release's schedule moved on, and a new Global event was
 * marked "in the back catalogue" by the one and counted by neither. The page
 * gets this from getStaticProps (lib/pulls/sources.ts, run against the release's
 * data by the content export), the same call that marks `inBacklog`.
 */
export interface BacklogSources {
  chapters: WithStageIds<Chapter>[];
  originiteByStageType: Record<string, number>;
  annihilationOrundum: number;
  playable: (WithStageIds<Pick<PastEvent, 'id' | 'name' | 'op' | 'stages' | 'stageCodes' | 'stageKinds'>> & { start?: string })[];
  resources: FirstClear[];
  annihilation: FirstClear[];
  paradox?: FirstClear[];
  /** Successful-clear sanity costs keyed by game stage ID; omitted costs stay unknown. */
  stageSanity?: Record<string, number>;
  freeRewards?: FreeReward[];
  beginnerRewards?: FreeReward[];
}

/** `stages`, `stageCodes` and `stageKinds` are absent from a release exported by code from before
 *  they were kept (the nightly release is compiled by main's code, so dev met one), and
 *  fillFromDeployment can only fill an item the deployment also knows. */
type WithStageIds<T extends { stages: string[]; stageCodes: string[]; stageKinds: StageKind[][] }> = Omit<T, 'stages' | 'stageCodes' | 'stageKinds'> & { stages?: string[]; stageCodes?: string[]; stageKinds?: StageKind[][] };

/**
 * The release's back catalogue with what an older release lacks filled in from the
 * deployment's own copy: each chapter's and event's stage ids and codes, each event's start
 * date, and the Annihilation maps it does not list (the permanent three, which pay
 * certificates rather than Orundum). The release's chapters and events stay the list: the
 * deployment's lags every Global event until a redeploy.
 */
export function fillFromDeployment(release: BacklogSources, deployment: BacklogSources): BacklogSources {
  const known = new Map<string, { stages?: string[]; stageCodes?: string[]; stageKinds?: StageKind[][]; start?: string }>([...deployment.chapters, ...deployment.playable].map((item) => [item.id, item]));
  /* The codes and kinds go with the ids they were written for: a release's own ids keep them
     only from a deployment entry with the very same ids. */
  const fill = <T extends { id: string; stages?: string[]; stageCodes?: string[]; stageKinds?: StageKind[][]; start?: string }>(item: T): T => {
    const same = known.get(item.id);
    const start = item.start || same?.start;
    const lined = (list: unknown[] | undefined) => !!item.stages && list?.length === item.stages.length;
    if (lined(item.stageCodes) && lined(item.stageKinds)) return start === item.start ? item : { ...item, start };
    const stages = item.stages ?? same?.stages;
    const matches = !!same?.stages && !!stages && same.stages.join() === stages.join();
    const stageCodes = lined(item.stageCodes) ? item.stageCodes : matches ? same!.stageCodes : undefined;
    const stageKinds = lined(item.stageKinds) ? item.stageKinds : matches ? same!.stageKinds : undefined;
    // Page props cannot carry undefined: a list nobody has stays out of the item.
    return { ...item, stages, stageCodes, ...(stageKinds ? { stageKinds } : {}), ...(start ? { start } : {}) };
  };
  const listed = new Set(release.annihilation.map((map) => map.id));
  const annihilation = [...release.annihilation, ...deployment.annihilation.filter((map) => !listed.has(map.id))].sort((a, b) => a.id.localeCompare(b.id));
  return { ...release, chapters: release.chapters.map(fill), playable: release.playable.map(fill), annihilation, stageSanity: { ...deployment.stageSanity, ...release.stageSanity }, paradox: (release.paradox ?? deployment.paradox ?? []).map(item => ({ ...deployment.paradox?.find(row => row.id === item.id), ...item })), freeRewards: release.freeRewards ?? deployment.freeRewards ?? [],
    ...(!release.freeRewards && !release.beginnerRewards && deployment.beginnerRewards ? { beginnerRewards: deployment.beginnerRewards } : {}) };
}

/**
 * What is LEFT of the back catalogue once the player says what they have done.
 *
 * A returning player is the normal case, not the exception: telling somebody
 * with three years of clears that 2,717 Originite Prime is waiting for them is
 * worse than not offering the figure at all. `doneEvents` is the set of event
 * ids already cleared; `doneStageTypes` covers the non-event pools, which are
 * all-or-nothing in practice -- somebody who has played the main story has
 * cleared essentially all of it.
 */
export function remainingBacklog(
  backlog: BacklogSources,
  doneEvents: ReadonlySet<string>,
  /** Chapter ids the reader has cleared, plus 'daily' for the resource stages.
   *  One set, because they are one question: what have you already done. */
  doneKeys: ReadonlySet<string>,
  annihilationDone: boolean,
): { originitePrime: number; annihilationOrundum: number; orundum: number; permits: number } {
  let op = 0;
  for (const c of backlog.chapters) {
    if (!doneKeys.has(c.id)) op += c.op;
  }
  /* The resource stages are the only first clears the chapters do not cover.
     'activity' is the events, counted below; 'main' and 'sub' are the chapters. */
  for (const [type, n] of Object.entries(backlog.originiteByStageType)) {
    if (type === 'activity' || type === 'main' || type === 'sub') continue;
    if (!doneKeys.has(type)) op += type === 'daily' ? Math.max(0, n - backlog.resources.reduce((sum, stage) => sum + (doneKeys.has(stage.id) ? stage.amount : 0), 0)) : n;
  }
  // Archived stage clears do not reopen expired event shops. Current shops
  // are counted once, in the scheduled event rewards instead.
  const free = freeRewardTotals(backlog.freeRewards ?? [], doneKeys, 0);
  const permits = free.permits;
  op += free.op;
  for (const ev of backlog.playable) {
    if (!doneEvents.has(ev.id)) op += ev.op;
  }
  const annihilationOrundum = annihilationDone ? 0 : Math.max(0, backlog.annihilationOrundum - backlog.annihilation.reduce((sum, stage) => sum + (doneKeys.has(stage.id) ? stage.amount : 0), 0));
  return {
    originitePrime: op,
    annihilationOrundum,
    orundum: op * ORUNDUM_PER_ORIGINITE + annihilationOrundum + free.orundum + (backlog.paradox ?? []).reduce((sum, stage) => sum + (doneKeys.has(stage.id) ? 0 : stage.amount), 0),
    permits,
  };
}

/**
 * The back catalogue as an imported account leaves it (lib/account/accountStore): each
 * chapter and event worth only its Originite stages the account has not cleared, a resource
 * stage done when cleared, and an Annihilation map done when every kill-count reward is
 * claimed. What it gives back is what remainingBacklog takes, so the totals and the
 * Unclaimed rewards panel come from one count. `annihilation` is null for a record from
 * before it was kept; the reader's own ticks say then.
 */
export function backlogFromAccount(backlog: BacklogSources, cleared: ReadonlySet<string>, annihilation: ReadonlySet<string> | null): {
  sources: BacklogSources; doneEvents: Set<string>; doneKeys: Set<string>;
  /** What the import can judge at all (an item it knows the stage ids of, every resource and
   *  paradox stage, annihilation when the save carries it): there its word is the account's,
   *  both ways (mergeImportedProgress). The rest it cannot say anything about. */
  knownKeys: Set<string>; knownEvents: Set<string>;
} {
  /* An item whose stage ids neither the release nor the deployment has counts in full: an
     import cannot say what of it is cleared, and the page answers the minimum left only
     when it knows. */
  const left = ({ stages, op }: { stages?: string[]; op: number }) => (stages ? stages.filter((id) => !cleared.has(id)).length : op);
  const chapters = backlog.chapters.map((chapter) => ({ ...chapter, op: left(chapter) }));
  const playable = backlog.playable.map((event) => ({ ...event, op: left(event) }));
  const doneKeys = new Set([
    ...chapters.filter((chapter) => !chapter.op).map((chapter) => chapter.id),
    ...backlog.resources.filter((stage) => cleared.has(stage.id.replace(/^resource:/, ''))).map((stage) => stage.id),
    ...(backlog.paradox ?? []).filter(stage => cleared.has(stage.id.replace(/^paradox:/, ''))).map(stage => stage.id),
    ...(annihilation ? backlog.annihilation.filter((map) => annihilation.has(map.id.replace(/^annihilation:/, ''))).map((map) => map.id) : []),
  ]);
  const knownKeys = new Set([
    ...backlog.chapters.filter((chapter) => chapter.stages).map((chapter) => chapter.id),
    ...backlog.resources.map((stage) => stage.id),
    ...(backlog.paradox ?? []).map((stage) => stage.id),
    ...(annihilation ? backlog.annihilation.map((map) => map.id) : []),
  ]);
  const knownEvents = new Set(backlog.playable.filter((event) => event.stages).map((event) => event.id));
  return { sources: { ...backlog, chapters, playable }, doneEvents: new Set(playable.filter((event) => !event.op).map((event) => event.id)), doneKeys, knownKeys, knownEvents };
}

/**
 * What an unticked chapter or event is still worth, with an import: what the import left of
 * it (backlogFromAccount's sources), or all of it when the import had it cleared and the
 * reader has unticked it since -- unticking says "count this", and counting nothing would make
 * the tick do nothing. A ticked one counts nothing either way (remainingBacklog).
 */
export function unclaimedBacklog(full: BacklogSources, fromAccount: BacklogSources): BacklogSources {
  const left = new Map([...fromAccount.chapters, ...fromAccount.playable].map((item) => [item.id, item.op]));
  const worth = <T extends { id: string; op: number }>(item: T): T => ({ ...item, op: left.get(item.id) || item.op });
  return { ...full, chapters: full.chapters.map(worth), playable: full.playable.map(worth) };
}

/*
 * A rerun of an event you have already cleared pays no Originite Prime -- the
 * first clears are spent. Two further things can come out of one, and neither
 * is counted here: the Intelligence Certification Store's 2,000 Orundum, which
 * only a player who bought the original shop out can reach, and the shop
 * operator handed out again, which a player who already has them converts to
 * Distinction Certificates. Both are conditional on what somebody did the first
 * time round, and this page answers the MINIMUM, so both are left out. They are
 * in the history if they are ever wanted back.
 */

/**
 * The Wishing Wall's floor, per day.
 *
 * You pick two tickets a day and keep only the HIGHEST -- the game's own rule
 * string says so -- and the possible values are 200/300/400/500/600/800. Both
 * picks coming up 200 is possible, so 200 a day is what is guaranteed. A day
 * under 400 earns a third pick tomorrow, which can only ever raise the result,
 * never lower it. Anything above 200 a day is luck.
 */
export { WISH_MIN_ORUNDUM } from './wishingWall';

/**
 * Headhunting permits an event's token shop stocks.
 *
 * NOT in the client data, and searched for thoroughly rather than assumed: an
 * event shop's only trace is `activity_table.basicInfo[act].templateShopId`, a
 * handle the client hands the server, which returns the stock. That id appears
 * nowhere else in any table, in either locale -- there is no goods list, no
 * price and no stock count to read. So this is a stated number, like
 * ORUNDUM_PER_PULL and MONTHLY_CARD_ORIGINITE before it: from the site owner,
 * who plays the game. Check in game before changing it.
 *
 * What IS derivable is whether an event has a shop at all, and that already
 * corrects the premise: only 64 of the 72 events that pay Originite have one.
 * The permits are gated on that flag, so a minigame -- which has no shop --
 * scores zero on its own rather than by being listed somewhere.
 */
export const EVENT_SHOP_PERMITS = 3;

export interface UpcomingBanner {
  announcedEventName?: string;
  announcedBannerName?: string;
  packTickets?: { start: number; pulls: number }[];
  server?: GameServer;
  name: string;
  aliases?: string[];
  /** The linked event still uses a predicted Global window in the schedule. */
  datesEstimated?: boolean;
  releaseTiming?: ReleaseTiming;
  globalLineupPending?: boolean;
  category: string;
  /** Calendar labels; exact source instants take precedence for availability. */
  start: string;
  end: string;
  startAt?: string;
  endAt?: string;
  days: number;
  sixStars: string[];
  alsoRatedUp: string[];
  image: string | null;
  event: string | null;
  rerun: boolean;
  op: number;
  opSource: 'cn' | 'global' | 'median' | 'none';
  cnAct: string | null;
  inBacklog: boolean;
  poolId: string | null;
  ruleType: string | null;
  freeDaily: number;
  freeTicket: number;
  /** Cumulative login/mail permit grants by banner day; absent for regular limited banners. */
  freeTicketSchedule?: { day: number; pulls: number }[];
  freePulls: number;
  wishActId: string | null;
  wishDays: number;
  wishOrundum: number;
  hasShop: boolean;
}

/**
 * The free pulls a banner gives you, by a given moment.
 *
 * BANNER-LOCKED, which is the whole point: the ten-roll permit is issued for
 * that pool alone and the daily ones are pulls on that pool. They expire with
 * it. So they are never savings -- a limited banner running between now and the
 * one you are saving for hands you nothing you can carry forward, and folding
 * them into a running total would be the most flattering wrong number this page
 * could produce.
 *
 * They count only for the banner being ASKED about, and only as far as the date
 * asked about: the permit is there on day one, the daily pulls arrive one a day.
 * That is most of the difference between the day-one and last-day figures for a
 * limited banner, and it is a real difference -- 11 free pulls against 24.
 */
export function bannerFreePulls(banner: UpcomingBanner, when: Date): number {
  const start = banner.startAt === undefined ? Date.parse(`${banner.start}T00:00:00Z`) : parseInstant(banner.startAt)?.getTime() ?? NaN;
  if (!Number.isFinite(start) || when.getTime() < start) return 0;
  // Older payloads have only UTC day labels. New payloads carry the owning
  // Global banner's actual opening/closing instants and reset on its game day.
  const end = planningWindowEnd(banner);
  if (!Number.isFinite(end)) return 0;
  const through = Math.min(when.getTime(), end - 1);
  const daysIn = banner.startAt === undefined ? Math.floor((when.getTime() - start) / 86400000) + 1
    : incomeBetween(new Date(start), new Date(through), banner.server ?? 'en').days + 1;
  const daily = Math.max(0, Math.min(banner.freeDaily, daysIn));
  return bannerTicketPulls(banner, daysIn) + daily;
}

/** Login and mailed permits remain usable until the banner closes. */
export function bannerTicketPulls(banner: UpcomingBanner, daysIn: number): number {
  if (daysIn < 1) return 0;
  return banner.freeTicketSchedule?.filter(grant => grant.day <= daysIn).reduce((sum, grant) => sum + grant.pulls, 0) ?? banner.freeTicket;
}

/** The reward schedule also contains events without a headhunting banner. */
export type PullEventReward = Pick<UpcomingBanner, 'name' | 'event' | 'releaseTiming' | 'start' | 'end' | 'startAt' | 'endAt' | 'rerun' | 'op' | 'opSource' | 'inBacklog' | 'hasShop' | 'wishActId' | 'wishDays' | 'wishOrundum'> & {
  shopPermits?: number;
  shopSource?: 'cn' | 'global';
  /** The token shop can remain open after playable stages close. */
  shopEndAt?: string;
  /** Preserve saved rerun choices previously keyed by banner name. */
  legacyNames?: string[];
  /** The game's activity id (data/pull-event-rewards.json cnAct, "act42sre"): a rerun's names
   *  the event it returns by the game's own convention (rerunStagePrefix). Absent in a release
   *  exported before it was kept; /pulls fills it from the deployment (fillRerunActivities). */
  cnAct?: string | null;
  /** The medal that marks the event a rerun returns as cleared on an account (its set's
   *  "complete all stages with 3-star ratings" medal, rerunClearMedal in schedule.ts): the
   *  game's save forgets a closed event's stage clears, the medal stays. Null for an event
   *  without one; absent in a release exported before it was kept (filled per request too). */
  clearMedal?: string | null;
  /** For an event with no such medal, the operator whose ownership marks it cleared
   *  (rerunClearOperator in schedule.ts): null for none, absent in a release exported before it. */
  clearOperator?: string | null;
};
export function eventWasCleared(event: PullEventReward, cleared: ReadonlySet<string>): boolean {
  return event.rerun && [event.name, ...(event.legacyNames ?? [])].some(name => cleared.has(name));
}
/** An event's plain name: no "[Side Story]" tag, no "Rerun", one case and one spacing, so a rerun
 *  and the back catalogue's entry for the event it returns meet on it. */
export const plainEventName = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().replace(/^\[[^\]]*\]\s*/, '').replace(/\s+rerun$/i, '');
/** The back catalogue's playable event a rerun returns, if the catalogue lists it. The export
 *  marks `inBacklog` with it (resolvePullEventSchedule), and the page reads a rerun's clear from
 *  it: the same match both ways, so what the backlog counts and what the rerun pays never both
 *  claim one event's Originite. */
export function rerunBacklogEvent<T extends { name: string }>(event: Pick<PullEventReward, 'name' | 'event'>, playable: readonly T[]): T | undefined {
  const key = plainEventName(event.event ?? event.name);
  return playable.find(known => plainEventName(known.name) === key);
}
/** The stage-id prefix of the event a rerun returns, by the game's own ids: "act42sre" (the
 *  rerun) runs the stages of "act42side" ("act42side_01", …), as every Record Restoration entry
 *  in data/pull-sources.json shows from act12 on. Older reruns (act5sre → act11d0) follow no
 *  rule; they find no stages and stay for the reader to tick. */
export const rerunStagePrefix = (cnAct: string | null | undefined) => cnAct && /sre$/.test(cnAct) ? `${cnAct.replace(/sre$/, 'side')}_` : null;
/** The battle stages of the event a rerun returns, among the stages the back catalogue prices
 *  (`stageSanity`, the game's stage ids): the ordinary ones, not the challenge-mode variants
 *  ("…#f#") and not the story stages that cost no sanity. */
export function rerunOriginalStages(event: Pick<PullEventReward, 'cnAct'>, stageSanity: Readonly<Record<string, number>> | undefined): string[] {
  const prefix = rerunStagePrefix(event.cnAct);
  return prefix && stageSanity ? Object.entries(stageSanity).filter(([id, sanity]) => id.startsWith(prefix) && !id.includes('#') && sanity > 0).map(([id]) => id) : [];
}
/** Imported stage records take priority when the event's stages are present, including a
 *  recorded stage that is still uncleared. Older imports can establish presence from clears.
 *  Only when event records are absent do medals, operator ownership or tracker ticks stand
 *  in for completion: the game drops closed events' stages while retaining their medals. */
export function rerunsClearedByTicks(events: readonly PullEventReward[], playable: readonly { id: string; name: string }[], doneEvents: ReadonlySet<string>,
  cleared: ReadonlySet<string> | null = null, stageSanity: Readonly<Record<string, number>> | undefined = undefined, medals: ReadonlySet<string> | null = null,
  operators: ReadonlySet<string> | null = null, recordedStages: ReadonlySet<string> | null = null): Set<string> {
  return new Set(events.filter(event => event.rerun).flatMap(event => {
    const stages = cleared ? rerunOriginalStages(event, stageSanity) : [];
    if (stages.some(id => (recordedStages ?? cleared)?.has(id))) {
      return stages.every(id => cleared!.has(id)) ? [event.name] : [];
    }
    if (event.clearMedal && medals?.has(event.clearMedal)) return [event.name];
    if (event.clearOperator && operators?.has(event.clearOperator)) return [event.name];
    const known = rerunBacklogEvent(event, playable);
    if (known && doneEvents.has(known.id)) return [event.name];
    return [];
  }));
}
export function eventShopPermits(event: PullEventReward): number {
  return event.shopPermits ?? (event.hasShop ? EVENT_SHOP_PERMITS : 0);
}

/** Remaining shop stock; purchases already reflected in holdings must not recur. */
export function remainingEventPermits(event: PullEventReward, collected: Readonly<Record<string, number>> = {}): number {
  return Math.max(0, eventShopPermits(event) - (collected[event.cnAct ?? event.name] ?? 0));
}
export function eventRewardsEnd(event: PullEventReward): number {
  return Math.max(planningWindowEnd(event), parseInstant(event.shopEndAt)?.getTime() ?? 0);
}

export interface BannerHaul {
  /** Events whose Originite counts by the boundary, and what they pay. */
  op: number;
  /** Wishing Wall Orundum under the chosen scenario. Not an event clear, so a cleared rerun
   *  does not cancel it and the back catalogue does not already hold it. */
  wishOrundum: number;
  wishWalls: PullEventReward[];
  /** Permits from the event shops, in PULLS. Bought with event currency, so a
   *  rerun you have already cleared still sells them -- unlike its Originite,
   *  which is spent. */
  permits: number;
  shops: PullEventReward[];
  counted: PullEventReward[];
  skipped: PullEventReward[];
}

export interface RerunOptions {
  now?: Date;
  collectedPermits?: Readonly<Record<string, number>>;
  wishingWallMode?: WishingWallMode;
  /** Reruns the reader has already cleared, which therefore pay nothing. */
  cleared: ReadonlySet<string>;
}

/**
 * What scheduled events pay by a given moment, including bannerless events.
 *
 * Forecast completed clears through the event's last playable instant. A banner
 * ending at the same instant must be able to use those rewards before it closes.
 * Earlier forecasts still do not assume that every stage has been cleared.
 *
 * A banner whose event is already in the back catalogue is skipped rather than
 * counted, because the back catalogue holds every event you can still play and
 * paying for it twice would be the easiest wrong number on the page.
 */
export function bannerHaul(
  banners: readonly PullEventReward[],
  by: Date,
  options: RerunOptions,
): BannerHaul {
  let op = 0;
  let wishOrundum = 0;
  let permits = 0;
  const counted: PullEventReward[] = [];
  const skipped: PullEventReward[] = [];
  const wishWalls: PullEventReward[] = [];
  const shops: PullEventReward[] = [];
  for (const b of banners) {
    const ended = planningWindowEnd(b) - 1 <= by.getTime();
    if (!ended) continue;

    /* The Wishing Wall is checked FIRST and on its own terms. It pays Orundum
       rather than stage clears, so none of the event bookkeeping applies to it:
       a rerun you have already cleared still has its wall, and the back
       catalogue -- which holds first clears -- never contained it. */
    const stagesOpen = !options.now || planningWindowEnd(b) > options.now.getTime();
    if (stagesOpen && b.wishOrundum > 0) {
      wishOrundum += !options.wishingWallMode || options.wishingWallMode === 'minimum'
        ? b.wishOrundum
        : wishingWallOrundum(b.wishDays, options.wishingWallMode);
      wishWalls.push(b);
    }

    if (!b.event) continue;

    /* The shop sells permits for event currency, which a rerun hands out again
       -- so a rerun you have already cleared still pays these even though its
       first-clear Originite is gone. */
    if (eventShopPermits(b) > 0 && (!options.now || eventRewardsEnd(b) > options.now.getTime())) {
      permits += remainingEventPermits(b, options.collectedPermits);
      shops.push(b);
    }
    if (!stagesOpen || b.inBacklog) { skipped.push(b); continue; }
    if (!eventWasCleared(b, options.cleared)) op += b.op;
    counted.push(b);
  }
  return { op, wishOrundum, wishWalls, permits, shops, counted, skipped };
}

export interface Holdings {
  orundum: number;
  originitePrime: number;
  /** Headhunting permits, counted in PULLS -- a ten-pull permit is ten. They
   *  are not currency and buy nothing else, so they are added at the end. */
  permits: number;
}

export interface Income {
  /** Daily resets crossed -- how many times the daily mission pays. */
  days: number;
  /** Weekly resets crossed -- the weekly mission AND the Annihilation cap. */
  weeks: number;
  /** Game-calendar months crossed at 04:00, for the certificate shop allowance. */
  months: number;
  daily: number;
  weekly: number;
  annihilation: number;
  /** Orundum only. Certificates are counted in pulls, not orundum. */
  orundum: number;
}

/**
 * How many times each reset falls in (from, to].
 *
 * COUNTED, not divided. `days / 7` is out by one most of the time: asking on a
 * Sunday about a banner ten days out crosses two weekly resets, not 1.43, and
 * the difference is 2,300 Orundum -- nearly four pulls. The site already knows
 * when the selected server resets (04:00 daily, Monday for the week), so this walks
 * them rather than approximating.
 */
export function incomeBetween(from: Date, to: Date, server: GameServer = 'en'): Income {
  if (!(to > from)) {
    return { days: 0, weeks: 0, months: 0, daily: 0, weekly: 0, annihilation: 0, orundum: 0 };
  }
  /* Bounded so a nonsense date cannot spin: ten years of resets is far past any
     banner anyone is planning for. */
  let days = 0;
  for (let t = getNextDailyReset(from, server); t <= to && days < 4000; t = getNextDailyReset(t, server)) days += 1;
  let weeks = 0;
  for (let t = getAnnihilationNextEnd(from, server); t <= to && weeks < 600; t = getAnnihilationNextEnd(t, server)) weeks += 1;

  /* Calendar months, which is what a monthly shop allowance follows -- not
     30-day blocks. */
  const startMonth = toServerTime(from, server), endMonth = toServerTime(to, server);
  const months = Math.max(0, (endMonth.getUTCFullYear() - startMonth.getUTCFullYear()) * 12 + endMonth.getUTCMonth() - startMonth.getUTCMonth());

  const daily = days * DAILY_ORUNDUM;
  const weekly = weeks * WEEKLY_ORUNDUM;
  const annihilation = weeks * ANNIHILATION_WEEKLY_ORUNDUM;
  return { days, weeks, months, daily, weekly, annihilation, orundum: daily + weekly + annihilation };
}

export interface PullTotal {
  /** Orundum in hand, plus everything that converts to it. */
  orundum: number;
  fromOriginite: number;
  /** Pulls that need no Orundum at all. */
  permits: number;
  pulls: number;
  /** Orundum left over after the last whole pull. */
  remainder: number;
}

/**
 * Holdings plus income, as pulls.
 *
 * Permits are added at the end rather than converted: a permit IS a pull, it
 * buys nothing else, and folding it into an Orundum total would let leftover
 * permit "value" combine with leftover Orundum into a pull neither could
 * actually pay for.
 */
export function pullsFrom(held: Holdings, income: Income): PullTotal {
  const originite = Math.max(0, Math.floor(held.originitePrime || 0));
  const fromOriginite = originite * ORUNDUM_PER_ORIGINITE;
  const orundum = Math.max(0, Math.floor(held.orundum || 0)) + fromOriginite + income.orundum;
  const permits = Math.max(0, Math.floor(held.permits || 0));

  return {
    orundum,
    fromOriginite,
    permits,
    pulls: Math.floor(orundum / ORUNDUM_PER_PULL) + permits,
    remainder: orundum % ORUNDUM_PER_PULL,
  };
}
