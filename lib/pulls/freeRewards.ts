import { eventTitle, isRerun } from '@/lib/events/eventName.mjs';

/** Backfill legacy welfare rows against the same event catalogue used by Schedule. */
export function withWelfareEventLinks(rewards: FreeReward[], events: readonly { name: string }[]): FreeReward[] {
  return rewards.map(reward => {
    if (reward.href || !reward.event || reward.group !== 'Welfare operators') return reward;
    const title = eventTitle(reward.event);
    const match = events.find(event => !isRerun(event.name) && eventTitle(event.name) === title);
    return match ? { ...reward, href: `/events/${encodeURIComponent(match.name)}` } : reward;
  });
}

export interface FreeReward {
  id: string;
  group: string;
  name: string;
  /** `rarity` (1-6) marks an operator, whose preview the Reward Tracker opens. */
  rewards: { id: string; name: string; count: number; op?: number; orundum?: number; permits?: number; restricted?: boolean; rarity?: number }[];
  startAt?: number;
  endAt?: number;
  href?: string;
  /** A welfare operator's event: the one whose missions or Record Restoration give it ('Welfare operators'). */
  event?: string;
  /** A welfare operator row's source (scripts/build/build-free-rewards.mjs): 'trail' Record
   *  Restoration, 'event' an event's missions, 'extra' other event data, 'retro' a main-story
   *  event's permanent missions. Absent on a release built before it. */
  source?: 'trail' | 'event' | 'extra' | 'retro';
  /** A 'retro' row's event window end (ms): the row itself has none, its missions being permanent. */
  eventEndAt?: number;
  /** Permanent currencies that are not already forecast as scheduled event rewards. */
  forecast: boolean;
  /** Imported saves do not contain this reward's mail claim history. */
  claimUnknown?: boolean;
  /** Registration window of a replacement Global beginner sign-in programme. */
  beginner?: { id: string; startTs: number; endTs?: number; current: boolean };
}

/** Add historical programmes without changing the default catalogue older builds read. */
export function allFreeRewards(catalogue: { rewards: FreeReward[]; beginnerRewards?: FreeReward[] }): FreeReward[] {
  return [...catalogue.rewards, ...(catalogue.beginnerRewards ?? [])];
}

/** Replacement rewards belong to the programme the account registered under. */
export function freeRewardsForAccount(rewards: FreeReward[], account: { server: string; profile?: { registeredAt: string | null }; rewardClaims?: { known: readonly string[] } } | null): FreeReward[] {
  const registered = account?.server === 'en' && account.profile?.registeredAt ? Date.parse(account.profile.registeredAt) / 1000 : NaN;
  const programme = rewards.flatMap(reward => reward.beginner ? [reward.beginner] : [])
    .filter(programme => programme.startTs <= registered && (programme.endTs === undefined || registered <= programme.endTs))
    .sort((a, b) => b.startTs - a.startTs)[0];
  return rewards.filter(reward => !reward.beginner || (programme ? reward.beginner.id === programme.id : reward.beginner.current)).map(reward => reward.id === 'free:welcome-mail' && account ? { ...reward, claimUnknown: !account.rewardClaims?.known.includes(reward.id) } : reward);
}
export function freeRewardAvailable(reward: FreeReward, now: number): boolean {
  return (!reward.startAt || reward.startAt <= now) && (!reward.endAt || now < reward.endAt);
}
export function freeRewardTotals(rewards: FreeReward[], done: ReadonlySet<string>, now: number) {
  return rewards.filter(reward => !reward.claimUnknown && !done.has(reward.id) && freeRewardAvailable(reward, now)).reduce((total, reward) => {
    for (const item of reward.rewards) { total.op += item.op ?? 0; total.orundum += item.orundum ?? 0; total.permits += item.permits ?? 0; }
    return total;
  }, { op: 0, orundum: 0, permits: 0 });
}

/** An operator among a row's items: its rarity, or for a release built before rarity was kept,
 *  a character id (an outfit's id carries its skin after an @). */
export const isOperatorReward = (item: FreeReward['rewards'][number]) => !!item.rarity || /^char_[^@#]+$/.test(item.id);

/**
 * A welfare operator a reader can actually still get, today: the Reward Tracker's overview
 * lists only these (the Free rewards tab keeps every row, for ticking).
 *   - Record Restoration ('trail'): the Archives keep an archived story's trail for good.
 *   - A main-story event's permanent missions ('retro', Viy's "Clear 17-13"): for good, as the
 *     game keeps them after the event closes (owner, 2026-10-21).
 *   - An event's own operator ('event', 'extra'): only while that event is open to
 *     play, to its endAt. After it, the operator is gone until
 *     the story reaches the Archives (then as a trail row). A collab event never reaches
 *     the Archives, so its operator (Senshi, Delicious On Terra) goes when the event does:
 *     the event window is what decides, as no game table marks an event a collab.
 * Sign-ins, pinboard and beginner rows that give an operator are not welfare operators.
 * A release built before `source`: a trail row by its id, a row with an end by that end,
 * and a row with neither (a 'retro' row) as before, while open to claim.
 */
export function obtainableWelfare(reward: FreeReward, now: number): boolean {
  if (reward.group !== 'Welfare operators' || !freeRewardAvailable(reward, now)) return false;
  if (isTrail(reward) || reward.source === 'retro') return true;
  const end = reward.endAt;
  return end === undefined ? !reward.source : now < end;
}

/** A Record Restoration row, by its source or, for a release built before `source`, its id. */
function isTrail(reward: FreeReward) { return reward.source === 'trail' || (!reward.source && reward.id.startsWith('free:trail:')); }

/** A free reward row's name, as its tick is labelled: the record's own ("Clear Main Storyline
 *  0-1"), or for the welcome mail, which has none to show, a kind the page words
 *  (components/pulls/strings.ts `free.welcomeMail`). */
export type FreeRewardLabel = { kind: 'welcomeMail' } | { kind: 'name'; name: string };
export const freeRewardLabel = (reward: FreeReward): FreeRewardLabel => reward.id === 'free:welcome-mail' ? { kind: 'welcomeMail' } : { kind: 'name', name: reward.name.replace(/Storyline(?=\d)/g, 'Storyline ') };

export type WelfareStatus = { kind: 'upcoming' | 'until'; at: number } | { kind: 'closed' | 'open' };
/** An event's name as the record has it, for `welfareCardFacts` where no reader's language applies. */
export const inEnglish = (name: string) => name;

/**
 * What a welfare operator's card says, in the overview and the Free rewards tab alike
 * (components/pulls/FreeOperator.tsx WelfareCard):
 *   - `task`: the row's own requirement, after its kind ("Viy · Event missions (permanent):
 *     Clear 17-13" gives "Clear 17-13"); none when the name carries none;
 *   - `source`: "Record Restoration · <story>", "<event> · permanent", or the event, the event
 *     named by `eventName` (the reader's language on a page, `inEnglish` where the source is
 *     English or a key);
 *   - `status`: 'upcoming' (opens `at`), 'closed' (no longer obtainable, obtainableWelfare),
 *     'until' (an event's own operator, to `at`), or 'open' (permanent, no end).
 */
export function welfareCardFacts(reward: FreeReward, now: number, eventName: (name: string) => string): { task: string | undefined; source: string; status: WelfareStatus } {
  const { task, source, status } = welfareCardParts(reward, now);
  const event = eventName(source.event);
  return {
    task: task?.kind === 'stars' ? `Earn ${task.text} from event stages` : task?.text,
    source: source.kind === 'trail' ? `Record Restoration · ${event}` : source.kind === 'retro' ? `${event} · permanent` : event,
    status,
  };
}

/** The same facts as kinds, for a page that words them in the reader's language
 *  (components/pulls/FreeOperator.tsx WelfareCard): `task` a Record Restoration's star count
 *  (`text` the record's own "12 stars") or the row's own requirement; `source` the record's
 *  event and whether it is a Record Restoration trail or an event's permanent missions. */
export function welfareCardParts(reward: FreeReward, now: number): {
  task: { kind: 'stars'; stars: number; text: string } | { kind: 'requirement'; text: string } | undefined;
  source: { kind: 'trail' | 'retro' | 'event'; event: string };
  status: WelfareStatus;
} {
  const trail = isTrail(reward);
  const requirement = reward.name.includes(': ') ? reward.name.slice(reward.name.lastIndexOf(': ') + 2) : undefined;
  const task = requirement === undefined ? undefined : trail && /^\d+ stars?$/.test(requirement)
    ? { kind: 'stars' as const, stars: parseInt(requirement, 10), text: requirement } : { kind: 'requirement' as const, text: requirement };
  const source = { kind: trail ? 'trail' as const : reward.source === 'retro' ? 'retro' as const : 'event' as const, event: reward.event ?? reward.name };
  const status: WelfareStatus = reward.startAt && now < reward.startAt ? { kind: 'upcoming', at: reward.startAt }
    : !obtainableWelfare(reward, now) ? { kind: 'closed' }
    : !trail && reward.source !== 'retro' && reward.endAt ? { kind: 'until', at: reward.endAt } : { kind: 'open' };
  return { task, source, status };
}

/** When a welfare row stops being obtainable (obtainableWelfare), Infinity for never. */
const closesAt = (reward: FreeReward) => (reward.source === 'retro' ? undefined : reward.endAt) ?? Infinity;

/** The welfare operators still to claim right now: every obtainable (obtainableWelfare),
 *  unclaimed row's operator, soonest to close first; of the permanent ones (Record
 *  Restoration), the newest first. */
export function freeOperatorsToClaim(rewards: FreeReward[], done: ReadonlySet<string>, now: number) {
  return rewards.filter(reward => !done.has(reward.id) && obtainableWelfare(reward, now))
    .flatMap(reward => reward.rewards.filter(isOperatorReward).map(item => ({ reward, operator: item })))
    .sort((a, b) => closesAt(a.reward) - closesAt(b.reward) || (b.reward.startAt ?? 0) - (a.reward.startAt ?? 0)
      || a.operator.name.localeCompare(b.operator.name));
}

/** An imported roster, by the game's character ids: the record's own (operatorIds), or for a
 *  record imported before it was kept, the owners of its default outfits (char_x#1, char_x#2:
 *  never a bought one, char_x@y#1, which can be bought without the operator). An inference
 *  about the save's characterSkins; a re-import's operatorIds settle it. None without an import. */
export function rosterOperatorIds(account: { operatorIds?: string[]; skins: string[] } | null): ReadonlySet<string> {
  if (!account) return new Set();
  return new Set(account.operatorIds ?? account.skins.map(skin => /^(char_\w+)#\d+\+?$/.exec(skin)?.[1]).filter((id): id is string => !!id));
}

/** The welfare operator rows an imported roster counts as claimed: an operator already in the
 *  roster has nothing left to get from any row that gives it -- the event's missions, its
 *  permanent missions or its Record Restoration (a second copy is only a potential token).
 *  Ticked while the operator is in the import, not stored, so the next import decides again. */
export function rosterClaimedWelfare(rewards: readonly FreeReward[], roster: ReadonlySet<string>): ReadonlySet<string> {
  if (!roster.size) return new Set();
  return new Set(rewards.filter(reward => reward.group === 'Welfare operators' && reward.rewards.some(isOperatorReward)
    && reward.rewards.filter(isOperatorReward).every(item => roster.has(item.id))).map(reward => reward.id));
}

/** Why a row the import settles is shown claimed and locked (components/pulls/FreeRewards, which
 *  words it: components/pulls/strings.ts `locked.*`). */
export type LockedReason = 'roster' | 'game';

/** The beginner rows an import settles while it lasts (not stored: the next import decides
 *  again): the ones the save records as received (lib/account/rewardClaims.ts: a collected
 *  programme mission or its completed mission group, a received sign-in day). Never the roster:
 *  an operator a sign-in gives (the older programme's 7-day sign-in, Cliffheart) is also in the
 *  headhunting pool, so owning her proves nothing, and a wrong tick hides a reward. A row the
 *  save knows unclaimed, or cannot speak to (the welcome mail, a sign-in day the save has no
 *  history for), stays the reader's to tick. */
export function importClaimedBeginner(rewards: readonly FreeReward[], claims: { claimed: readonly string[] } | undefined): ReadonlyMap<string, LockedReason> {
  const claimed = new Set(claims?.claimed);
  return new Map(rewards.filter(reward => reward.group === 'Beginner rewards' && claimed.has(reward.id)).map(reward => [reward.id, 'game' as const]));
}

/** A welfare operator as its event's page lists it: one per operator, with how it is earned. */
export interface EventWelfareOperator { name: string; rarity: number; task: string | null; source: string; characterId?: string }
/** Resolve game display names through character IDs, including rows from older releases.
 * Never guess identity by rearranging names: alternate forms can share those words. */
export function canonicalEventWelfare(operators: readonly EventWelfareOperator[], rewards: readonly FreeReward[], catalogue: readonly { name: string; rarity: number; charIds: readonly string[] }[]): EventWelfareOperator[] {
  const byId = new Map(catalogue.flatMap(op => op.charIds.map(id => [id, op] as const)));
  const legacyIds = new Map(rewards.flatMap(row => row.rewards.filter(isOperatorReward).map(item => [item.name, item.id] as const)));
  const result = new Map<string, EventWelfareOperator>();
  for (const operator of operators) {
    const characterId = operator.characterId ?? legacyIds.get(operator.name);
    const canonical = characterId && byId.get(characterId);
    const resolved = canonical ? { ...operator, characterId, name: canonical.name, rarity: canonical.rarity } : operator;
    if (!result.has(resolved.name)) result.set(resolved.name, resolved);
  }
  return [...result.values()];
}
/** The welfare operators the event at `href` (its page, `/events/<name>`) gives: the Reward
 *  Tracker's own rows (withWelfareEventLinks links each to its event), so the two always agree. */
export function eventWelfareOperators(rewards: readonly FreeReward[], href: string): EventWelfareOperator[] {
  const out = new Map<string, EventWelfareOperator>();
  for (const reward of rewards) {
    if (reward.group !== 'Welfare operators' || reward.href !== href) continue;
    const { task, source } = welfareCardFacts(reward, 0, inEnglish);
    for (const item of reward.rewards) {
      if (!isOperatorReward(item) || out.has(item.name)) continue;
      out.set(item.name, { name: item.name, rarity: item.rarity ?? 0, task: task ?? null, source, characterId: item.id });
    }
  }
  return [...out.values()];
}

const STAR_FOLDERS = ['one', 'two', 'three', 'four', 'five', 'six'];
const STAR_ICON = /^\/(one|two|three|four|five|six)-star-icons\/(.+) - Base\.webp$/;
/** The operators an event's reward lists give that are not its welfare ones (GALLUS² on Critical
 *  Phase Transition's sign-in), once each with the list it is in: the list's label ("Login
 *  event", "Missions", "Events Store"), not its in-game title. An operator is an item whose icon
 *  is an operator's (getOperatorIconPath): its folder is the rarity and its file the operator's
 *  name, so this needs no roster and runs on a page read from a published release, whose paths
 *  are URL-encoded ("GALLUS%C2%B2%20-%20Base.webp"). */
export function eventRewardOperators(stores: readonly { type: string; name: string; items: readonly { iconPath: string | null }[] }[], welfare: readonly EventWelfareOperator[]): EventWelfareOperator[] {
  const out: EventWelfareOperator[] = [];
  for (const store of stores) for (const item of store.items) {
    let path = item.iconPath ?? '';
    try { path = decodeURIComponent(path); } catch { /* a stray % in a raw path: read it as it is */ }
    const match = STAR_ICON.exec(path);
    if (!match) continue;
    const name = match[2];
    if (welfare.some((op) => op.name === name) || out.some((op) => op.name === name)) continue;
    out.push({ name, rarity: STAR_FOLDERS.indexOf(match[1]) + 1, task: null, source: store.type || store.name });
  }
  return out;
}
