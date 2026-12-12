import { expect, test } from '@playwright/test';
import type { Catalog } from '../../components/dashboard/CampaignEditor';
import { ADMIN_VIEWS, adminViewQuery } from '../../components/dashboard/admin/adminViews';
import type { SponsorCampaign } from '../../lib/sponsors/campaigns';
import { expectAdminView, openAdmin, pushAdmin } from './admin-shell';

/*
 * Admin sits in the site's frame like every page: the census cannot measure it (the route
 * needs a sign-in, and /admin-preview is not in a production build), so this does, view
 * by view. Nothing in a view may start before the title or end after the nav's last
 * control, and every view starts 24px under the top bar's hairline, as a page's first
 * content starts 24px under its header. Admin once ran 60px past the nav on both sides
 * at 1440, and its views started anywhere from 0 to 40px under the bar.
 */

const campaign: SponsorCampaign = {
  id: 'sample-campaign', sponsor: 'Sample', status: 'active', url: '/',
  image: '/site-updates/tools-menu-desktop.png', alt: 'Sample artwork', width: 588, height: 602,
  placements: ['header'], startAt: null, endAt: null,
};
const catalog: Catalog = { base: [campaign], edits: [], events: [], groups: {} };

test('every Admin view stays in the site frame and starts 24px under the top bar', async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog }, __N_SSP: true } }));
  await openAdmin(page, '?tab=overview');
  for (const view of ADMIN_VIEWS) {
    await pushAdmin(page, `?${new URLSearchParams(adminViewQuery(view.key))}`);
    await expectAdminView(page, view.label);
    // A view that loads draws its first line (a heading, a note or an error) once it answers.
    await expect(page.locator('[data-admin-view]:visible').locator('h2, p, [role="alert"]').first()).toBeVisible();
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const header = document.querySelector('header.page-header') ?? document.querySelector('header')!;
      const cs = getComputedStyle(header);
      const hb = header.getBoundingClientRect();
      const frame = [hb.left + parseFloat(cs.paddingLeft), hb.right - parseFloat(cs.paddingRight)];
      const workspace = document.getElementById('admin-workspace')!;
      const bar = workspace.querySelector('[data-admin-current]')!.closest('p')!.parentElement!;
      const panel = [...workspace.querySelectorAll<HTMLElement>('[data-admin-view]')].find(e => !e.hidden)!;
      const outside: string[] = [];
      let top = Infinity;
      for (const e of [...workspace.querySelectorAll('aside, aside *'), ...workspace.querySelectorAll('[data-admin-current]'), panel, ...panel.querySelectorAll('*')]) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(e).position === 'fixed') continue;
        if (e !== panel && panel.contains(e) && getComputedStyle(e).visibility !== 'hidden') top = Math.min(top, r.top);
        if (r.left < frame[0] - 1 || r.right > frame[1] + 1) outside.push(`${e.tagName}.${String(e.className).slice(0, 48)} ${Math.round(r.left)}-${Math.round(r.right)}`);
      }
      return { frame: frame.map(Math.round), outside: outside.slice(0, 5), gap: Math.round(top - bar.getBoundingClientRect().bottom) };
    });
    expect(m.outside, `${view.label}: outside the frame ${m.frame.join('-')}`).toEqual([]);
    expect(Math.abs(m.gap - 24), `${view.label}: first content ${m.gap}px under the top bar`).toBeLessThanOrEqual(1);
  }
});
