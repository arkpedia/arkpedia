import announcements from '@/data/event-announcements.json';
import { packDisplayName, ticketDisplayName } from '@/lib/selectors/ticketDisplayName';
import { announcedRewards, type TicketDetails } from './announcements';
import { preferredPackGroups } from './packRegions';
import type { EventExtras, TableRewardGroup } from './tableRewards';
import type { ResolvedRewardStore } from './rewardTotals';

export type TicketAcquisition = 'paid' | 'free';

export interface EnrichedTicketDetails extends TicketDetails {
  acquisition?: TicketAcquisition;
  packName?: string;
}

interface TicketAcquisitionInfo {
  acquisition: TicketAcquisition;
  packName?: string;
}

interface Supplement { groups: TableRewardGroup[]; tickets: Record<string, TicketDetails> }
const supplements = announcements.events as unknown as Record<string, Supplement>;

const FREE_GROUP_KINDS = new Set<TableRewardGroup['kind']>([
  'login',
  'banner-gift',
  'mail',
  'missions',
  'milestones',
  'first-clear',
  'pray',
]);

const FREE_TICKET_NAME_RE = /\b(?:starter|activity|special event)\b/i;
const FREE_TICKET_CN_RE = /活动/;
const FREE_DESCRIPTION_RE = /\b(?:log\s*in|logging\s*in|beginner\s+login|free\s+(?:reward|gift|selector))\b/i;
const PAID_TICKET_NAME_RE = /(?:celebration|fan appreciation)\s+operator\s+permit|top\s+operator\s+transfer\s+permit(?:\s*-\s*kernel)?$|感谢庆典干员凭证|中坚高级干员调用凭证|高级干员调用凭证/i;
const PACK_CONTENTS_LINE_RE = /\b(?:contents|includes)\s*[:：]/i;
const PACK_HEADER_LINE_RE = /\bpack(?:age)?\b/i;

/** Format a pack title cleanly (trims whitespace, maps CN pack names, normalizes ALL-CAPS English headers). */
export function formatTicketPackName(rawPackName: string | null | undefined): string | undefined {
  const display = packDisplayName(rawPackName ?? null);
  if (!display) return undefined;
  if (/^[^a-z]+$/.test(display) && /[A-Z]/.test(display)) {
    return display.toLowerCase().replace(/(^|[\s\-–/(\[])([a-z])/g, (_, prefix: string, first: string) => `${prefix}${first.toUpperCase()}`);
  }
  return display;
}

/** Detect a pack listing absorbed into a `news` section's lines (e.g. Lone Trail news/344). */
function findPackInLines(lines: readonly string[] | undefined, ticketName: string): { matched: boolean; packName?: string } {
  if (!lines?.length) return { matched: false };
  const needle = ticketName.toLowerCase();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!PACK_CONTENTS_LINE_RE.test(line) || !line.toLowerCase().includes(needle)) continue;
    for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
      const candidate = lines[j]?.trim();
      if (!candidate) continue;
      if (PACK_HEADER_LINE_RE.test(candidate)) {
        return { matched: true, packName: formatTicketPackName(candidate) };
      }
    }
    return { matched: true };
  }
  return { matched: false };
}

/** Deterministic fallback when a ticket is not linked to a pack or free reward group. */
function inferTicketAcquisition(ticketName: string, description?: string): TicketAcquisition | undefined {
  const display = ticketDisplayName(ticketName);
  if (FREE_TICKET_NAME_RE.test(ticketName) || FREE_TICKET_NAME_RE.test(display) || FREE_TICKET_CN_RE.test(ticketName)) {
    return 'free';
  }
  if (description && FREE_DESCRIPTION_RE.test(description)) {
    return 'free';
  }
  if (PAID_TICKET_NAME_RE.test(ticketName) || PAID_TICKET_NAME_RE.test(display)) {
    return 'paid';
  }
  return undefined;
}

function findPackInGroup(group: TableRewardGroup, ticketName: string): string | undefined {
  const match = group.packs?.find(p => p.contents.some(c => c.name === ticketName) || p.name === ticketName);
  return formatTicketPackName(match?.name);
}

/** Build-time acquisition resolver using owning and sibling reward groups. */
function resolveTicketAcquisitionFromGroups(
  ticketName: string,
  detail: { description?: string; acquisition?: TicketAcquisition; packName?: string | null },
  owningGroup: TableRewardGroup | undefined,
  allGroups: readonly TableRewardGroup[],
): TicketAcquisitionInfo | null {
  const explicitPack = formatTicketPackName(detail.packName);
  if (detail.acquisition) {
    return { acquisition: detail.acquisition, ...(explicitPack ? { packName: explicitPack } : {}) };
  }

  if (owningGroup?.kind === 'packs') {
    const packName = findPackInGroup(owningGroup, ticketName) ?? explicitPack;
    return { acquisition: 'paid', ...(packName ? { packName } : {}) };
  }

  for (const group of allGroups) {
    if (group.kind !== 'packs') continue;
    const packName = findPackInGroup(group, ticketName);
    if (packName) return { acquisition: 'paid', packName };
  }

  const textSources = owningGroup?.kind === 'news' || owningGroup?.kind === 'notice'
    ? [owningGroup, ...allGroups]
    : allGroups;
  for (const group of textSources) {
    if (group.kind !== 'news' && group.kind !== 'notice') continue;
    const found = findPackInLines(group.lines, ticketName);
    if (found.matched) return { acquisition: 'paid', ...(found.packName ? { packName: found.packName } : {}) };
  }

  if (owningGroup && FREE_GROUP_KINDS.has(owningGroup.kind)) {
    return { acquisition: 'free' };
  }
  if (allGroups.some(g => FREE_GROUP_KINDS.has(g.kind) && g.items.some(item => item.name === ticketName))) {
    return { acquisition: 'free' };
  }

  const inferred = inferTicketAcquisition(ticketName, detail.description);
  if (inferred) {
    return { acquisition: inferred, ...(inferred === 'paid' && explicitPack ? { packName: explicitPack } : {}) };
  }
  if (owningGroup?.kind === 'notice') {
    return { acquisition: 'free' };
  }
  return null;
}

/** App-side wrapper over `announcedRewards` that attaches `acquisition` and `packName` to each ticket
 * without modifying the importer-mirrored `lib/events/announcements.ts`. */
export function announcedEventRewards(name: string, groups: TableRewardGroup[]): {
  groups: TableRewardGroup[];
  tickets: Record<string, EnrichedTicketDetails>;
} {
  const result = announcedRewards(name, groups);
  const preferred = preferredPackGroups(groups);
  const supplement = supplements[name];
  const owningGroup = new Map<string, TableRewardGroup>();
  for (const group of preferred.filter(g => g.region === 'CN')) {
    for (const ticketName of Object.keys(group.tickets ?? {})) owningGroup.set(ticketName, group);
  }
  for (const group of preferred.filter(g => g.region !== 'CN')) {
    for (const ticketName of Object.keys(group.tickets ?? {})) owningGroup.set(ticketName, group);
  }

  const tickets: Record<string, EnrichedTicketDetails> = {};
  for (const [ticketName, ticket] of Object.entries(result.tickets)) {
    const owner = owningGroup.get(ticketName);
    const contextGroups = owner ? preferred : (supplement?.groups ?? result.groups);
    const resolved = resolveTicketAcquisitionFromGroups(ticketName, ticket, owner, contextGroups);
    tickets[ticketName] = resolved
      ? { ...ticket, acquisition: resolved.acquisition, ...(resolved.packName ? { packName: resolved.packName } : {}) }
      : ticket;
  }

  return { groups: result.groups, tickets };
}

/** Runtime backfill for `pages/events/[slug].tsx` `finalize` on already-published event props. */
export function resolveTicketAcquisitionFromProps(
  ticketName: string,
  detail: { description?: string; acquisition?: TicketAcquisition; packName?: string | null },
  extras: Pick<EventExtras, 'packs' | 'news'> & Partial<Pick<EventExtras, 'notices'>> | undefined,
  rewardStores: readonly Pick<ResolvedRewardStore, 'items'>[] | undefined,
): TicketAcquisitionInfo | null {
  const explicitPack = formatTicketPackName(detail.packName);
  let matchedPack: string | undefined;
  for (const group of extras?.packs ?? []) {
    const pack = group.packs.find(p => p.contents.some(c => c.name === ticketName) || p.name === ticketName);
    if (pack) {
      matchedPack = formatTicketPackName(pack.name);
      break;
    }
  }

  if (detail.acquisition) {
    const packName = detail.acquisition === 'paid' ? (explicitPack ?? matchedPack) : undefined;
    return { acquisition: detail.acquisition, ...(packName ? { packName } : {}) };
  }

  if (matchedPack) {
    return { acquisition: 'paid', packName: matchedPack };
  }

  if (rewardStores?.some(store => store.items.some(item => item.name === ticketName))) {
    return { acquisition: 'free' };
  }

  for (const section of [...(extras?.news ?? []), ...(extras?.notices ?? [])]) {
    const found = findPackInLines(section.lines, ticketName);
    if (found.matched) {
      return { acquisition: 'paid', ...(found.packName ? { packName: found.packName } : {}) };
    }
  }

  const inferred = inferTicketAcquisition(ticketName, detail.description);
  if (!inferred) return null;
  if (inferred === 'paid') {
    const isKernel = /kernel|中坚/i.test(ticketName);
    const fallbackPack = explicitPack ?? extras?.packs
      ?.flatMap(group => group.packs)
      .map(pack => formatTicketPackName(pack.name))
      .find(name => name && (isKernel
        ? /^Rhodes Island Headhunting Pack\s*-\s*Kernel$/i.test(name)
        : /^Rhodes Island Headhunting Pack$/i.test(name)));
    return { acquisition: 'paid', ...(fallbackPack ? { packName: fallbackPack } : {}) };
  }
  return { acquisition: 'free' };
}
