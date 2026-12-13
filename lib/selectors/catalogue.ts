import fs from 'node:fs';
import path from 'node:path';
import { getAllOperators } from '@/lib/operators/operators';
import { getSkillList, type Operator } from '@/lib/operators/operatorTypes';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { operatorHref } from '@/lib/operators/operatorHref';
import { howToUseVideoId } from './howToUse';
import { EXTRA_SELECTOR_COPY } from './editorial';
import { GLOBAL_NOTICE, NEWCOMER, PREVIEW_NAME, STANDARD_NAME, STARTER } from './confirmedOffers';
import { announcedRewards } from '@/lib/events/announcements';
import { formatTicketPackName } from '@/lib/events/ticketAcquisition';
import { publicFileExists } from '@/lib/assets/publicAssets';
import { rewardIconPath } from '@/lib/events/rewardIcons';
import { resolvePackArt } from '@/lib/events/packArt.mjs';
import { publishedArt } from '@/lib/art/publishedArt';
import { eventTitle } from '@/lib/events/eventName.mjs';
import { getEventCalendar } from '@/lib/home/frontPageContent';
import { englishSelectorTicketName, isSelectorCardVisible, packDisplayName } from './ticketDisplayName';
import type { EventRewardsFile, TableRewardGroup } from '@/lib/events/tableRewards';
import { FINAL_STATS_ROWS } from '@/lib/results/finalPollResults';
import ratingsData from '@/data/selector-ratings.json';
import packArt from '@/data/event-pack-art.json';
import selectorTickets from '@/data/selector-tickets.json';
import type { TicketDetails } from '@/lib/events/announcements';
import type { ResolvedTicket } from '@/components/events/RewardDetails';
import type { SelectorCandidate } from './scoring';

/** Optional manual overrides for label/pack metadata; automated discovery also reads
 *  event-rewards.json for active/upcoming Global and CN selector tickets. */
export interface SelectorTicketCard {
  name: string;
  /** English title when the confirmed name differs from the stable lookup key. */
  displayName?: string;
  label: string;
  pack: string | null;
  imagePath: string | null;
  kind?: 'free' | 'paid';
  event?: string;
  region?: string;
  /** ISO end timestamp for confirmed Global events; null for CN/curated/evergreen cards. */
  eventEndAt?: string | null;
}
interface SelectorTicketOverride { name: string; label: string; pack: string | null }
const EVENT = selectorTickets.event;
const OVERRIDES = selectorTickets.tickets as SelectorTicketOverride[];
const FREE_TICKET_KINDS = new Set<TableRewardGroup['kind']>(['login', 'banner-gift', 'mail', 'notice']);

export { isSelectorCardVisible };

function englishTicketName(ticketName: string, isPaid: boolean, eventName: string): string | undefined {
  return englishSelectorTicketName(ticketName, isPaid, eventTitle(eventName));
}

function englishPackName(packName: string | null): string | null {
  return packDisplayName(packName);
}

/** Parse the last YYYY/MM/DD or YYYY-MM-DD date in an event dateRange as an ISO UTC end string (no clock read). */
function parseDateRangeEndIso(dateRange: string | undefined): string | null {
  if (!dateRange) return null;
  const matches = [...dateRange.matchAll(/(\d{4})[/-](\d{2})[/-](\d{2})/g)];
  const last = matches.at(-1);
  if (!last) return null;
  return `${last[1]}-${last[2]}-${last[3]}T23:59:59Z`;
}

function readEventRewardsFile(): EventRewardsFile | null {
  try {
    const file = path.join(process.cwd(), 'data', 'event-rewards.json');
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8')) as EventRewardsFile;
  } catch {
    return null;
  }
}

function findSixStarOperator(roster: readonly Operator[], operatorName: string): Operator | undefined {
  const key = (s: string) => s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  const target = key(operatorName);
  return roster.find(op => op.rarity === 6 && (op.name === operatorName || [op.name, ...(op.aliases ?? [])].some(alias => key(alias) === target)));
}
/** Scan direct damage descriptions, not mentions of damage taken or allies' buffs.
 * Includes attacks by summons (e.g. Mon3tr), conversion skills and retaliatory damage. */
export function damageTypes(op: Operator) {
  const traits = typeof op.trait === 'string' ? [op.trait] : Object.values(op.trait ?? {});
  const texts = [...traits, ...getSkillList(op).flatMap(s => s.levels.map(l => l.description ?? '')),
    ...(op.talents ?? []).flatMap(t => t.rows.map(r => r.description ?? ''))];
  const deals = (type: string) => texts.some(t => typeof t === 'string' && new RegExp(`(?:deal\\w*|inflict\\w*|attacks?|convert\\w*)[^.;\\n]{0,180}\\b${type} damage\\b`, 'i').test(t));
  return { arts: deals('Arts'), trueDamage: deals('True') };
}
/** Base talents only: skills and module talent upgrades never grant this bonus. */
export function hasTalentReveal(op: Operator): boolean {
  return (op.talents ?? []).some(t => t.rows.some(r => {
    const text = (r.description ?? '').replace(/<[^>]*>/g, '');
    return /\breveals?\b[^.;\n]{0,120}\binvisible\b|\benemies\b[^.;\n]{0,120}\blose\s+invisibility\b|\b(?:removes?|disables?)\s+(?:the\s+)?invisibility\b/i.test(text);
  }));
}
export function buildSelectorCatalogue() {
  const roster = getAllOperators();
  const ratings = ratingsData.ratings as Record<string, number>;
  const community = new Map(FINAL_STATS_ROWS.filter(row => row.n > 0).map(row => [row.operator_name, row.mean]));
  const candidates: SelectorCandidate[] = roster.filter(op => op.rarity === 6).map(op => {
    const skills = getSkillList(op);
    // Count each skill once; a main M3 and a sub breakpoint on the same skill are one main skill.
    const priorities = skills.map(s => s.recommendation?.some(r => r.priority === 'main') ? 'main'
      : s.recommendation?.some(r => r.priority === 'sub') ? 'sub' : null);
    return { name: op.name, id: op.internalName ?? op.name, caster: op.class === 'Caster', supporter: op.class === 'Supporter',
      talentReveal: hasTalentReveal(op), ...damageTypes(op),
      kukkikaze: ratings[op.internalName ?? ''] ?? null, community: community.get(op.name) ?? null,
      mainSkills: priorities.filter(p => p === 'main').length, subSkills: priorities.filter(p => p === 'sub').length,
      isModule: (op.modules ?? []).some(m => /^ISW[- ]/.test(m.name ?? '')),
      raModule: (op.modules ?? []).some(m => /^RA[- ]/.test(m.name ?? '')) };
  });
  const allRewards = readEventRewardsFile();
  // Only Global groups can supersede this guide's previews. In particular
  // the independent Global gift in /4797 shares a key with a CN login offer.
  const groups = allRewards?.events[EVENT]?.groups.filter(g => g.region === 'Global') ?? [];
  const eventRewards = announcedRewards(EVENT, groups);
  const offer = groups.find(group => group.kind === 'packs' && group.source === GLOBAL_NOTICE);
  const announced: Record<string, TicketDetails> = { ...eventRewards.tickets,
    'Top Operator Transfer Permit - Starter': {
      source: 'https://closure.wiki/items/voucher_recruitR6_pick5301',
      ...EXTRA_SELECTOR_COPY['Top Operator Transfer Permit - Starter'],
      operators: ['Blaze', 'Exusiai', 'SilverAsh', 'Saria', 'Mountain', 'Thorns'],
    },
  };
  const tickets: Record<string, ResolvedTicket> = {};
  const seen = new Set<string>();
  const overridePacks = new Set(OVERRIDES.map(card => card.pack).filter((p): p is string => !!p));
  const packArtTable = packArt as Record<string, string>;
  const cards: SelectorTicketCard[] = OVERRIDES.map(card => {
    const item = card.name === PREVIEW_NAME ? STANDARD_NAME : card.name;
    const confirmed = card.pack && offer?.packs?.some(pack =>
      pack.name === card.pack && pack.contents.some(content => content.name === item))
      ? offer.tickets?.[item] : undefined;
    const ticket = confirmed ?? announced[card.name];
    if (!ticket) throw new Error(`Missing current selector: ${card.name}`);
    seen.add(card.name);
    const isStarter = card.name === 'Top Operator Transfer Permit - Starter';
    const kind = isStarter || !card.pack ? 'free' : 'paid';
    tickets[card.name] = {
      ...ticket,
      acquisition: kind,
      ...(kind === 'paid' && card.pack ? { packName: card.pack } : {}),
      operators: ticket.operators.map(name => {
        const op = findSixStarOperator(roster, name);
        if (!op) throw new Error(`Unknown selector operator: ${name}`);
        return { name: op.name, iconPath: getOperatorIconPath(op), href: operatorHref(op.name, null), howToUseVideoId: howToUseVideoId(op) };
      }),
    };
    const imagePath = isStarter ? '/material-icons/Top Operator Transfer Permit - Starter.webp' : card.pack ? packArtTable[card.pack] : rewardIconPath({ name: card.name, type: 'material', id: null }, () => null, publicFileExists);
    return { ...card, ...(confirmed && item !== card.name ? { displayName: item } : {}), kind, imagePath: imagePath ?? null };
  });

  // Automated discovery of both free and paid 6★ selector tickets from event-rewards.json
  // with zero clock reads at export; Global eventEndAt timestamps are filtered at render time.
  // selector-tickets.json remains an optional label/pack override rather than a manual gatekeeper.
  const calendarByName = new Map(getEventCalendar().map(ev => [ev.name, ev]));
  if (allRewards?.events) {
    for (const [eventName, entry] of Object.entries(allRewards.events)) {
      const calEvent = calendarByName.get(eventName);
      const calEndIso = calEvent && !calEvent.isPredicted && eventName !== EVENT
        ? parseDateRangeEndIso(calEvent.dateRange)
        : null;
      const groups = entry.groups ?? [];
      const orderedGroups = [...groups].sort((a, b) => (a.region === 'CN' ? 1 : 0) - (b.region === 'CN' ? 1 : 0));
      for (const group of orderedGroups) {
        if (!group.tickets) continue;
        const groupEndIso = typeof group.end === 'string' && Number.isFinite(Date.parse(group.end)) ? group.end : null;
        if (group.region !== 'CN' && !calEvent && !groupEndIso && eventName !== EVENT) continue;
        const eventEndAt = group.region === 'CN' || eventName === EVENT ? null : (groupEndIso ?? calEndIso);
        const isPaid = group.kind === 'packs';
        const isFree = FREE_TICKET_KINDS.has(group.kind);
        if (!isPaid && !isFree) continue;
        for (const [ticketName, details] of Object.entries(group.tickets)) {
          if (seen.has(ticketName) || !details?.operators?.length) continue;
          const resolvedOps = details.operators.map(opName => findSixStarOperator(roster, opName));
          if (resolvedOps.some(op => !op)) continue;
          const rawPack = isPaid
            ? group.packs?.find(p => p.contents.some(c => c.name === ticketName) || p.name === ticketName)?.name ?? null
            : null;
          const displayName = englishTicketName(ticketName, isPaid, eventName);
          const displayPack = englishPackName(rawPack);
          // Avoid duplicating a pack already represented by selector-tickets.json for the curated EVENT.
          if (eventName === EVENT && displayPack && overridePacks.has(displayPack)) continue;
          const resolvedArt = rawPack
            ? (resolvePackArt(packArtTable, group.source, rawPack)?.path ?? packArtTable[rawPack] ?? (displayPack ? packArtTable[displayPack] : null) ?? null)
            : null;
          const imagePath = (resolvedArt ? publishedArt(resolvedArt) ?? resolvedArt : null)
            ?? rewardIconPath({ name: ticketName, type: 'material', id: null }, () => null, publicFileExists)
            ?? (displayName ? rewardIconPath({ name: displayName, type: 'material', id: null }, () => null, publicFileExists) : null)
            ?? null;
          const isKernel = /kernel|中坚/i.test(ticketName);
          seen.add(ticketName);
          const ticketPackName = isPaid ? formatTicketPackName(rawPack) : undefined;
          tickets[ticketName] = {
            ...details,
            acquisition: isPaid ? 'paid' : 'free',
            ...(ticketPackName ? { packName: ticketPackName } : {}),
            operators: (resolvedOps as Operator[]).map(op => ({
              name: op.name,
              iconPath: getOperatorIconPath(op),
              href: operatorHref(op.name, null),
              howToUseVideoId: howToUseVideoId(op),
            })),
          };
          cards.push({
            name: ticketName,
            ...(displayName ? { displayName } : {}),
            label: isPaid ? (isKernel ? 'Purchasable Kernel 6★ selector' : 'Purchasable 6★ selector') : 'Gifted 6★ selector',
            pack: displayPack,
            imagePath,
            kind: isPaid ? 'paid' : 'free',
            event: eventName,
            ...(group.region ? { region: group.region } : {}),
            ...(eventEndAt ? { eventEndAt } : {}),
          });
        }
      }
    }
  }
  const newcomerGroup = offer ?? eventRewards.groups.find(group => group.packs?.some(pack => pack.name === NEWCOMER));
  if (!newcomerGroup) throw new Error('Missing newcomer pack source');
  // The two offers in /4814 share the same choice. Read the published
  // memberships and fail if a new offer requires separate pool cards.
  const offers = [NEWCOMER, STARTER].map(name => offer?.packs?.find(pack => pack.name === name));
  const choices = offers.map(pack => pack?.notes?.flatMap(note => {
    const match = /^Type-([αβγ]) Headhunting Permit \(★6 Operators: (.+)\)$/.exec(note);
    return match ? [{ name: match[1], names: match[2].split(', ') }] : [];
  }));
  if (offer && (offers.some(pack => pack?.limit !== 2) || !choices[0] || choices[0].map(pool => pool.name).join('') !== 'αβγ'
    || choices[0].some(pool => new Set(pool.names).size !== 3 || pool.names.length !== 3)
    || JSON.stringify(choices[0]) !== JSON.stringify(choices[1]))) {
    throw new Error('Check Newcomer and Starter selector pools against the Global announcement.');
  }
  const pools = (choices[0] ?? [
    { name: 'α', names: ['Ascalon', 'Typhon', "Ho'olheyak"] },
    { name: 'β', names: ['Lemuen', 'Nymph', 'Jessica the Liberated'] },
    { name: 'γ', names: ['Goldenglow', 'Reed the Flame Shadow', 'Gnosis'] },
  ]).map(pool => ({ name: pool.name, operators: pool.names.map(name => {
    const op = roster.find(op => op.name === name && op.rarity === 6);
    if (!op) throw new Error(`Unknown pool operator: ${name}`);
    return { name, iconPath: getOperatorIconPath(op), href: operatorHref(name, null), howToUseVideoId: howToUseVideoId(op) };
  }) }));
  const name = NEWCOMER;
  const packName = offer ? `${NEWCOMER} / ${STARTER}` : 'Newcomer / Welcome Special Headhunting Pack';
  tickets[name] = { source: newcomerGroup.source, ...EXTRA_SELECTOR_COPY[name],
    acquisition: 'paid',
    packName,
    operators: pools.flatMap(pool => pool.operators), pools };
  cards.push({ name, label: 'Three-operator ticket pools', pack: packName, imagePath: packArtTable[name] ?? null, kind: 'paid' });
  return { tickets, cards, candidates };
}
