import type { Skin } from './skinTypes';

/** Catalogue sources, independent of temporary shop, draw and event windows.
 * The schedule's isNonShopReward also admits packs, codes and unknowns. Here
 * we require evidence of a reward, never just a missing Originite Prime price. */
export const SKIN_SOURCES = ['reward', 'shop', 'exchange', 'pack', 'other'] as const;
type Source = typeof SKIN_SOURCES[number];

const EVENT_EXCHANGES = ['Red Wine Championship Committee', 'Node Furnace', 'Unoccupied Canoe Port', 'A School for Item Spirits'];
export function isEventExchange(title: string): boolean {
  return EVENT_EXCHANGES.includes(title);
}

export function skinAcquisition({ howToObtain, release }: Pick<Skin, 'howToObtain' | 'release'>) {
  const how = howToObtain?.trim().replace(/^\[CN\]\s*/i, '') ?? '';
  if (how === 'Record Restoration') return 'restoration';
  if (how === 'Code redemption') return 'code';
  if (/^(?:Outfit Store \(free, clear |Clear |Episode \d+ .+\(clear )/i.test(how)) return 'clear';
  if (/^Outfit (?:Store|shop)\b/i.test(how)) return 'shop';
  if (/^Packs Store\b|\bPack$/i.test(how)) return 'pack';
  // In event-stores the Holographic Restorer and Interactive Exhibition
  // charge event currency. Neither is the permanent Record Restoration reward.
  if (/^(?:Certificate Store|Crystallization Sanctuary|Secret Sanctuary|Crystal Showroom)\b/i.test(how)
    || how === 'Interactive Exhibition' || how.endsWith('(Holographic Restoration)')
    || isEventExchange(how.split(' (')[0])) return 'exchange';
  if (/\b(?:Login|Sign-In) Event\b|^Log in to the game\b|^Reach Doctor level .*sign-in/i.test(how)
    || (/^Day \d+$/i.test(how) && /\b(?:Login|Sign-In) Event\b/i.test(release ?? ''))) return 'login';
  if (/^Reach Level \d+ in |\bmilestone\b/i.test(how)) return 'milestone';
  if (/^Event reward \(|^Expansional Rewards\b|\(Expansional Reward\)$/i.test(how)) return 'reward';
  return 'other';
}

export function skinSource(method: ReturnType<typeof skinAcquisition>): Source {
  switch (method) {
    case 'login':
    case 'clear':
    case 'milestone':
    case 'restoration': return 'reward';
    case 'code': return 'other';
    default: return method;
  }
}
