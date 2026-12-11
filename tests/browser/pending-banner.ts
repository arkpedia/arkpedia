import type { Page } from '@playwright/test';

/** A special banner (Orienteering or Locating) whose Global lineup is still pending
 *  (globalLineupPending) and has not ended, read from /gacha-simulator's own banners, or null
 *  when the pinned data has none. Which banner that is moves with the data: Orienteering #8
 *  until its lineup is confirmed. Leaves the page on /gacha-simulator. */
export async function pendingSpecialBanner(page: Page): Promise<string | null> {
  await page.goto('/gacha-simulator');
  const banners = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!).props.pageProps.banners as { name: string; global_window?: { endAt?: string } | null; globalLineupPending?: boolean }[];
  // No Global window yet (global_date null), or one that has not ended.
  const open = (b: (typeof banners)[number]) => !b.global_window?.endAt || Date.parse(b.global_window.endAt) > Date.now();
  return banners.find(b => b.globalLineupPending && /^(?:Orienteering|Locating)\b/.test(b.name) && open(b))?.name ?? null;
}
