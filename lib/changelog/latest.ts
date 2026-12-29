import type { Edition } from '@/lib/edition/editions';

/** Only these timestamps ship with navigation. The changelog test checks each against its feed. */
export const LATEST_CHANGE: Record<Edition, string> = {
  arknights: '2026-12-29T09:36:00Z',
  endfield: '2026-12-29T09:36:00Z',
};
