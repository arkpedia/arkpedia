import { useCallback } from 'react';
import { ALL_TAB, EXTRA_TABS } from '@/lib/events/rewardTabs';
import { EVENTS_STORE, TABLE_REWARD_LABEL } from '@/lib/events/tableRewards';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';

type Key = keyof typeof EVENT_TEXT.messages;

/**
 * The words the reward code keys its rows, tabs and sources by (lib/events/rewardSummary.ts
 * ROWS, TABLE_REWARD_LABEL, EVENTS_STORE, the All and Announced tabs), each with its message.
 * The English stays the key: tab links, the infographic and the row totals read it.
 */
const LABELS: Record<string, Key> = {
  [ALL_TAB]: 'reward.all',
  [EXTRA_TABS.notices]: 'reward.announced',
  [EVENTS_STORE]: 'reward.eventsStore',
  [TABLE_REWARD_LABEL.login!]: 'reward.loginEvent',
  [TABLE_REWARD_LABEL.mail!]: 'reward.mail',
  [TABLE_REWARD_LABEL.missions!]: 'reward.missions',
  // A furniture piece's source when the event's missions give it (tableRewards.ts furniturePieceSource).
  'Event missions': 'reward.eventMissions',
  [TABLE_REWARD_LABEL.milestones!]: 'reward.milestones',
  [TABLE_REWARD_LABEL['first-clear']!]: 'reward.firstClears',
  [TABLE_REWARD_LABEL.pray!]: 'reward.wishingWall',
  Chips: 'reward.chips',
  'Skill summaries': 'reward.skillSummaries',
  'Module materials': 'reward.moduleMaterials',
  EXP: 'reward.exp',
  LMD: 'reward.lmd',
  Headhunting: 'reward.headhunting',
  Recruitment: 'reward.recruitment',
  Sanity: 'reward.sanity',
  'Chip catalysts': 'reward.chipCatalysts',
  Vouchers: 'reward.vouchers',
  'Furniture parts': 'reward.furnitureParts',
  Operators: 'reward.operators',
  Outfits: 'reward.outfits',
  Furniture: 'reward.furniture',
  Other: 'reward.other',
};

/** The message for a reward label, with its values, or null for a name the code does not
 *  give (a store's own, a record's). */
export function rewardLabelMessage(label: string): { key: Key; params?: { tier: string } } | null {
  const tier = /^Tier (\d) materials$/.exec(label);
  if (tier) return { key: 'reward.tier', params: { tier: tier[1] } };
  return Object.hasOwn(LABELS, label) ? { key: LABELS[label] } : null;
}

/** A reward row's, tab's or source's name in the reader's language. A store's own name is
 *  shown as it is. */
export function useRewardLabel(): (label: string) => string {
  const t = useSiteText(EVENT_TEXT);
  return useCallback((label: string) => {
    const message = rewardLabelMessage(label);
    return message ? t(message.key, message.params) : label;
  }, [t]);
}
