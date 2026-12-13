/** Site-written copy used in addition to the event release's ticket records. */
export const EXTRA_SELECTOR_COPY = {
  'Top Operator Transfer Permit - Starter': { description: 'Choose one of these six operators with the beginner login reward.' },
  'Newcomer Special Headhunting Pack': {
    description: 'Compare the three ticket pools. Each score adds the points of all three operators.',
    note: 'Choose one ticket type. You cannot change it after purchase. Each 10-pull guarantees one random 6★ Operator from that pool. Limit 2 purchases.',
  },
} as const;

/** Retain the precise evidence for old prepared releases only. */
export const PREVIOUS_POOL_NOTE = 'JP preview. A ticket guarantees one random 6★ from the chosen pool, not all three. Global availability awaits confirmation.';
