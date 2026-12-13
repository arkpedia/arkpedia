import type { ResolvedTicket } from '@/components/events/RewardDetails';
import type { SelectorTicketCard } from './catalogue';

export const GLOBAL_NOTICE = 'https://www.arknights.global/news/4814';
export const PREVIEW_NAME = '2026 Celebration Operator Permit';
export const STANDARD_NAME = 'Top Operator Transfer Permit';
export const KERNEL_NAME = 'Top Operator Transfer Permit - Kernel';
export const NEWCOMER = 'Newcomer Special Headhunting Pack';
export const STARTER = 'Starter Special Headhunting Pack';

// Global notice /4814, inclusive UTC-7 minutes. The two ten-pull packs
// use the same pool but have different eligibility and expiry rules.
export const GLOBAL_OFFER = {
  start: '2026-10-14 08:00',
  saleEnd: '2026-11-11 03:59',
  newcomerEnd: '2026-10-28 03:59',
  newcomerExpiry: '2026-11-26 03:59',
  starterRegistrationEnd: '2027-07-01 03:59',
} as const;

// The three existing page keys also identify recommendation and review records.
// An earlier event has a different pool under the same final Standard title.
const previews = new Map([
  [PREVIEW_NAME, 'https://www.youtube.com/watch?v=htcg3Sr_z0s&t=6901'],
  [KERNEL_NAME, 'https://www.youtube.com/watch?v=htcg3Sr_z0s&t=6955'],
  [NEWCOMER, 'https://www.youtube.com/watch?v=htcg3Sr_z0s&t=6819'],
]);

type Catalogue = { cards: SelectorTicketCard[]; tickets: Record<string, ResolvedTicket> };

export function hasPreviewOffers({ tickets }: Catalogue) {
  return Array.from(previews).some(([name, source]) => tickets[name]?.source === source);
}

function sameOperators(a: ResolvedTicket['operators'], b: ResolvedTicket['operators']) {
  const names = new Set(a.map(op => op.name));
  return a.length === b.length && names.size === a.length && b.every(op => names.delete(op.name));
}

/** Bridge a prepared page compiled before the Global announcement was wired
 * in. Only refresh that exact preview and pool. Keep links, icons, order and
 * all other event records from the active release. */
export function refreshPreviewOffers<P extends Catalogue>(loaded: P, bundled: Catalogue): P {
  const tickets = { ...loaded.tickets };
  const cards = loaded.cards.map(card => {
    const old = loaded.tickets[card.name];
    const confirmed = bundled.tickets[card.name];
    if (!old || !previews.has(card.name) || previews.get(card.name) !== old.source ||
      confirmed?.source !== GLOBAL_NOTICE || !sameOperators(old.operators, confirmed.operators)) return card;
    if (card.name === NEWCOMER) {
      const pools = confirmed.pools;
      if (!old.pools || pools?.length !== 3 || old.pools.length !== 3 ||
        new Set(old.pools.map(pool => pool.name)).size !== 3 ||
        !old.pools.every(pool => pools.some(next => next.name === pool.name &&
          sameOperators(pool.operators, next.operators)))) return card;
    }
    const updated = bundled.cards.find(c => c.name === card.name);
    if (!updated) return card;
    tickets[card.name] = { ...old, source: confirmed.source, description: confirmed.description,
      note: confirmed.note, packName: confirmed.packName };
    return { ...card, pack: updated.pack, ...(updated.displayName && { displayName: updated.displayName }) };
  });
  return { ...loaded, cards, tickets };
}
