import type { Edition } from '@/lib/edition/editions';

/** Only these timestamps ship with navigation. The changelog test checks each against its feed. */
export const LATEST_CHANGE: Record<Edition, string> = {
  arknights: '2026-12-22T10:30:00Z',
  endfield: '2026-12-18T11:20:00Z',
};
