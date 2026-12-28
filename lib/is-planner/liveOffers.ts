import type { Frame } from './mapCapture';
import type { SquadOperator } from './squad';
import { operatorDrawer, recruitOffers } from './visionSquad';
import { vouchers, type Offer } from './advice';
import { encounterRewards, rewardSlots, rewardTitle } from './visionTitle';
import { ownedPanel, readOfferGrid, rewardArtwork } from './visionInventory';

export type LiveOffers = { mode: 'Recruit' | 'Rewards' | 'Shop'; ids: string[]; ambiguous: number; separate?: boolean; slots?: (string | null)[] };

// Only named candidates leave the frame reader. Never use a match here
// as evidence of ownership or as a change to the map.
export function readLiveOffers(frame: Frame, operators: SquadOperator[], artifacts: Offer[] = [], atTrader = false): LiveOffers | undefined {
  if (ownedPanel(frame) || operatorDrawer(frame)) return;
  const recruits = recruitOffers(frame, operators);
  if (recruits) {
    const ids = recruits.filter((id): id is string => !!id);
    if (!ids.length) return;
    const ambiguous = recruits.length - ids.length;
    return { mode: 'Recruit', ids, ambiguous, ...(ambiguous && { slots: recruits }) };
  }
  const slots = rewardSlots(frame);
  const ids: string[] = [];
  const order: (string | null)[] = [];
  let ambiguous = 0;
  if (slots.length) {
    for (const { x, obtain } of slots) {
      const ticket = !obtain && rewardTitle(frame, x, false, vouchers);
      if (ticket) { ids.push(ticket); order.push(ticket); continue; }
      const art = rewardArtwork(frame, x, obtain);
      const title = rewardTitle(frame, x, obtain, artifacts, false);
      // Disagreement is safer left open. An unreadable icon can still
      // be identified by a distinctive full title.
      const id = title && (!art || art.includes(title)) ? title : !title && art?.length === 1 ? art[0] : undefined;
      order.push(id ?? null);
      if (id) ids.push(id);
      else ambiguous++;
    }
    if (ids.length || slots[0].obtain) return { mode: 'Rewards', ids: [...new Set(ids)], ambiguous, slots: order, ...(!slots[0].obtain && { separate: true }) };
  }
  const choices = encounterRewards(frame, artifacts);
  if (choices.length) return { mode: 'Rewards', ids: choices, ambiguous: 0 };
  const height = Math.floor(frame.height * .88);
  const { hits, positions } = readOfferGrid({ width: frame.width, height, data: frame.data.subarray(0, frame.width * height * 4) });
  if (!hits.length) return;
  // A trader tile can have just one remaining offer. Away from one,
  // require a multi-row display of similarly spaced item icons.
  const grid = positions.length >= 3 && positions.some(a =>
    positions.some(b => Math.abs(a.y - b.y) < 20 && Math.abs(a.x - b.x) > 60) &&
    positions.some(b => Math.abs(a.x - b.x) < 25 && Math.abs(a.y - b.y) > 60));
  order.length = 0;
  for (const hit of hits) {
    const options = hit.suggested ? [hit.suggested] : hit.variants ?? [hit.id];
    order.push(options.length === 1 ? options[0] : null);
    if (options.length === 1) ids.push(options[0]);
    else ambiguous++;
  }
  return { mode: atTrader || grid ? 'Shop' : 'Rewards', ids: [...new Set(ids)], ambiguous, slots: order };
}

export function offerKey(view?: LiveOffers) {
  return view ? [view.mode, view.separate, view.ambiguous, ...(view.slots ?? view.ids)].join('/') : '';
}
