import { endOf, startOf, statusOf, type Entry } from './calendar';
import { servers, type Server } from './server';

/*
 * Arkpedia Endfield's gacha simulator: what each open or announced banner can give, and the pulls.
 *
 * The rates, guarantees and line-ups are the game's own tables (arkpedia-data's endfield-gacha
 * stage); the banners and their dates are the official notices' (endfield-events). Pure, so the
 * API (pages/api/endfield/gacha.ts) and the page share it and a test can pull with fixed luck.
 *
 * Three things neither source says, as the simulator has them:
 * - the rate-up operator is half of the 6★ (endfield.wiki.gg, Headhunting), the rest equal;
 * - a rising 6★ rate takes from the 4★;
 * - an issue's guaranteed weapon is the last of its ten.
 */

export type Stars = 6 | 5 | 4;
type Rates = { six: number; five: number; four: number };
export interface HeadhuntingRules {
  rates: Rates;
  risesAt: number; rise: number;
  fiveWithin: number; sixWithin: number; upWithin: number;
  /** After this many pulls, a free ten (Urgent Recruitment). */
  urgentAt: number[];
  dossierAt?: number; tokenEvery: number;
}
export interface IssueRules { rates: Rates; fiveWithin: number; sixWithinIssues: number; upWithinIssues: number; rewardAt: number; rewardEvery: number }
interface Pool { id: string; kind: string; version?: string; up: string; upShare?: number; six: string[]; five: string[]; four: string[] }
export interface GachaRecord { headhunting: Record<string, HeadhuntingRules>; issue: Record<string, IssueRules>; pools: Pool[] }

export interface Item { id: string; name: string; rarity: Stars; image: string; /** Class or weapon type. */ word: string; element?: string }
export interface Banner {
  entry: Entry;
  up: string; upShare: number;
  six: string[]; five: string[]; four: string[];
  headhunting?: HeadhuntingRules;
  issue?: IssueRules;
}
export interface Simulator { banners: Banner[]; items: Record<string, Item> }

/** Half of a banner's 6★ are its rate-up operator: https://endfield.wiki.gg/wiki/Headhunting. */
const OPERATOR_UP_SHARE = 0.5;
const CHARTERED = 'Chartered Headhunting';
export const COST = { oroberyl: 500, tickets: 1980 };
/** Arsenal Tickets a headhunting pull gives back, as each Chartered notice lists them. */
export const TICKETS: Record<Stars, number> = { 6: 2000, 5: 200, 4: 20 };
export const PER_ISSUE = 10;

/**
 * A newly announced Chartered banner the tables do not have yet: its rate-up, the two before it as
 * its notice lists them, and the operators who never leave. Nothing when the notice has no list.
 */
function announced(entry: Entry, pools: Pool[]): Pool | undefined {
  const ids = [entry.operators?.[0]?.id, ...(entry.earlier ?? []).map(({ id }) => id)];
  const last = pools.findLast(({ kind }) => kind === CHARTERED);
  if (entry.kind !== CHARTERED || entry.operators?.length !== 1 || ids.length !== 3 || !last || !ids.every(id => id !== undefined)) return undefined;
  const raised = new Set([...pools.map(({ up }) => up), ...ids]);
  return { ...last, id: entry.id, up: ids[0]!, six: [...ids as string[], ...last.six.filter(id => !raised.has(id))] };
}

const byPlace = (entry: Entry) => (entry.group === 'issue' ? 2 : 0) + (entry.kind.startsWith('RE-Factor') ? 1 : 0);

/** The banners that can be simulated at `now`: open on either server, or announced. */
export function buildSimulator(record: GachaRecord, versions: { version: string; entries: Entry[] }[], items: Record<string, Item>, now: number): Simulator {
  const banners = versions.flatMap(({ version, entries }) => entries.flatMap((entry): Banner[] => {
    const headhunting = record.headhunting[entry.kind], issue = record.issue[entry.kind];
    if (!headhunting && !issue) return [];
    if ((Object.keys(servers) as Server[]).every(server => statusOf(entry, server, now) === 'ended')) return [];
    const raised = (headhunting ? entry.operators : entry.weapons)?.map(({ id }) => id) ?? [];
    const pool = record.pools.find(({ kind, up, version: of }) => kind === entry.kind && raised.length === 1 && up === raised[0] && (of === undefined || of === version))
      ?? announced(entry, record.pools);
    if (!pool || ![...pool.six, ...pool.five, ...pool.four].every(id => Object.hasOwn(items, id))) return [];
    const { up, six, five, four } = pool;
    return [{ entry, up, upShare: pool.upShare ?? OPERATOR_UP_SHARE, six, five, four, ...(headhunting ? { headhunting } : { issue }) }];
  })).sort((a, b) => byPlace(a.entry) - byPlace(b.entry) || startOf(b.entry, 'asia') - startOf(a.entry, 'asia'));
  const used = new Set(banners.flatMap(({ six, five, four }) => [...six, ...five, ...four]));
  return { banners, items: Object.fromEntries(Object.entries(items).filter(([id]) => used.has(id))) };
}

/** The banners as one server has them now: those open first, then those to come. */
export function bannersOn(simulator: Simulator, server: Server, now: number, using: (id: string) => boolean = () => false): Banner[] {
  const status = ({ entry }: Banner) => statusOf(entry, server, now);
  return [...simulator.banners.filter(banner => status(banner) === 'live'), ...simulator.banners.filter(banner => status(banner) === 'upcoming'),
    ...simulator.banners.filter(banner => status(banner) === 'ended' && using(banner.entry.id))];
}

/** The API's answer, or null when it is not one. */
export function readSimulator(value: unknown): Simulator | null {
  const { banners, items } = (value ?? {}) as Partial<Simulator>;
  if (!Array.isArray(banners) || !items || typeof items !== 'object') return null;
  return { items, banners: banners.filter(({ entry, up, six, five, four, headhunting, issue }) => entry?.id && Number.isFinite(startOf(entry, 'asia'))
    && (entry.end === null || Number.isFinite(endOf(entry, 'asia'))) && (headhunting || issue)
    && [up, ...six, ...five, ...four].every(id => Object.hasOwn(items, id))) };
}

export interface Pull {
  id: string; rarity: Stars;
  /** The pull, or the issue, it came with. */
  number: number;
  /** A free ten's, or an issue reward: counted toward nothing. */
  free?: 'urgent' | 'reward';
  /** Which guarantee gave it. */
  guarantee?: 'six' | 'up';
  up?: boolean;
}
export interface Session {
  /** Pulls of a headhunting banner, issues of a weapon one. */
  count: number;
  sinceSix: number;
  sinceFive: number;
  /** The rate-up came from a counted pull, which ends its guarantee. */
  upDone: boolean;
  /** Free tens earned and not used. */
  urgent: number;
  /** Arms Offering Crates earned (the reader's pick of weapon, so not a pull). */
  crates: number;
  history: Pull[];
}
export const newSession = (): Session => ({ count: 0, sinceSix: 0, sinceFive: 0, upDone: false, urgent: 0, crates: 0, history: [] });

/** The rates of the `n`th pull since the last 6★, before the 5★ guarantee. */
export function ratesAt({ rates, risesAt, rise, sixWithin }: HeadhuntingRules, n: number): Rates {
  const six = n >= sixWithin ? 1 : Math.min(1, rates.six + Math.max(0, n - risesAt + 1) * rise);
  const five = Math.min(rates.five, 1 - six);
  return { six, five, four: 1 - six - five };
}

/** The rates of the reader's next pull, with the guarantees due on it. */
export function nextRates({ headhunting, issue }: Banner, { count, sinceSix, sinceFive, upDone }: Session): Rates {
  if (!headhunting) return issue!.rates;
  if (!upDone && count + 1 >= headhunting.upWithin) return { six: 1, five: 0, four: 0 };
  const rates = ratesAt(headhunting, sinceSix + 1);
  return sinceFive + 1 >= headhunting.fiveWithin ? { six: rates.six, five: 1 - rates.six, four: 0 } : rates;
}

type Luck = () => number;
const pick = (ids: string[], luck: Luck) => ids[Math.floor(luck() * ids.length)];

function draw(banner: Banner, stars: Stars, luck: Luck, forceUp = false): { id: string; rarity: Stars; up?: boolean } {
  if (stars !== 6) return { id: pick(stars === 5 ? banner.five : banner.four, luck), rarity: stars };
  if (forceUp || luck() < banner.upShare) return { id: banner.up, rarity: 6, up: true };
  return { id: pick(banner.six.filter(id => id !== banner.up), luck), rarity: 6 };
}
/** `atLeastFive`: what would be a 4★ is a 5★. */
function stars(rates: Rates, luck: Luck, atLeastFive: boolean): Stars {
  const roll = luck();
  return roll < rates.six ? 6 : atLeastFive || roll < rates.six + rates.five ? 5 : 4;
}

/** `times` pulls of a headhunting banner, one after the other. */
export function headhunt(banner: Banner, session: Session, times: number, luck: Luck = Math.random): { session: Session; pulls: Pull[] } {
  const rules = banner.headhunting!;
  const next = { ...session };
  const pulls: Pull[] = [];
  for (let i = 0; i < times; i++) {
    const number = next.count + 1, n = next.sinceSix + 1;
    const owed = !next.upDone && number >= rules.upWithin;
    const rarity = owed ? 6 : stars(ratesAt(rules, n), luck, next.sinceFive + 1 >= rules.fiveWithin);
    const result = draw(banner, rarity, luck, owed);
    pulls.push({ ...result, number, ...(owed ? { guarantee: 'up' as const } : rarity === 6 && n >= rules.sixWithin && { guarantee: 'six' as const }) });
    next.count = number;
    next.sinceSix = rarity === 6 ? 0 : n;
    next.sinceFive = rarity >= 5 ? 0 : next.sinceFive + 1;
    next.upDone ||= !!result.up;
    if (rules.urgentAt.includes(number)) next.urgent += 1;
  }
  return { session: { ...next, history: [...session.history, ...pulls] }, pulls };
}

/** A free ten: the base rates, a 5★ or better in it, and no counter moved. */
export function urgentRecruitment(banner: Banner, session: Session, luck: Luck = Math.random): { session: Session; pulls: Pull[] } {
  if (!session.urgent) return { session, pulls: [] };
  const { rates } = banner.headhunting!;
  const pulls: Pull[] = [];
  for (let i = 0; i < 10; i++) {
    const last = i === 9 && pulls.every(({ rarity }) => rarity === 4);
    pulls.push({ ...draw(banner, stars(rates, luck, last), luck), number: session.count, free: 'urgent' });
  }
  return { session: { ...session, urgent: session.urgent - 1, history: [...session.history, ...pulls] }, pulls };
}

/** What an issue's count earns: the crate first, then the rate-up weapon and the crate in turn. */
export function issueReward({ rewardAt, rewardEvery }: IssueRules, count: number): 'crate' | 'up' | null {
  const step = (count - rewardAt) / rewardEvery;
  return step < 0 || !Number.isInteger(step) ? null : step % 2 ? 'up' : 'crate';
}

/** One issue: ten weapons. */
export function openIssue(banner: Banner, session: Session, luck: Luck = Math.random): { session: Session; pulls: Pull[] } {
  const rules = banner.issue!;
  const count = session.count + 1;
  const pulls: Pull[] = [];
  for (let i = 0; i < PER_ISSUE; i++) {
    const last = i === PER_ISSUE - 1;
    const owedUp = last && !session.upDone && count >= rules.upWithinIssues && !pulls.some(({ up }) => up);
    const owedSix = last && session.sinceSix + 1 >= rules.sixWithinIssues && !pulls.some(({ rarity }) => rarity === 6);
    const rarity = owedUp || owedSix ? 6 : stars(rules.rates, luck, last && pulls.every(({ rarity }) => rarity === 4));
    pulls.push({ ...draw(banner, rarity, luck, owedUp), number: count, ...(owedUp ? { guarantee: 'up' as const } : owedSix && { guarantee: 'six' as const }) });
  }
  const reward = issueReward(rules, count);
  const all: Pull[] = reward === 'up' ? [...pulls, { id: banner.up, rarity: 6, up: true, number: count, free: 'reward' }] : pulls;
  return { pulls: all, session: {
    ...session, count,
    sinceSix: pulls.some(({ rarity }) => rarity === 6) ? 0 : session.sinceSix + 1,
    upDone: session.upDone || pulls.some(({ up }) => up),
    crates: session.crates + (reward === 'crate' ? 1 : 0),
    history: [...session.history, ...all],
  } };
}

/** Each item's chance within its own rarity. */
export const shareOf = (banner: Banner, id: string): number =>
  id === banner.up ? banner.upShare : banner.six.includes(id) ? (1 - banner.upShare) / (banner.six.length - 1)
    : 1 / (banner.five.includes(id) ? banner.five : banner.four).length;

const field = (value: string | number) => /[",\r\n]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value);
/** The pulls oldest first, one row each, in the columns a spreadsheet charts as they are. */
export function historyCsv(banner: Banner, items: Record<string, Item>, history: Pull[]): string {
  const rows = history.map(({ id, rarity, number, free, guarantee, up }) =>
    [number, items[id].name, rarity, up ? 1 : 0, guarantee ? 1 : 0, free ? 1 : 0, banner.entry.name, banner.entry.kind]);
  const columns = [banner.issue ? 'issue' : 'pull', banner.issue ? 'weapon' : 'operator', 'rarity', 'rate_up', 'guarantee', 'free', 'banner', 'banner_type'];
  return `﻿${[columns, ...rows].map(row => row.map(field).join(',')).join('\r\n')}\r\n`;
}
