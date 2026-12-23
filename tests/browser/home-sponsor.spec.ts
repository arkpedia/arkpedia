import { expect, test } from '@playwright/test';
import type { SponsorCampaign } from '../../lib/sponsors/campaigns';

// Reproduce the live campaign's spelling and different main/mobile aspect
// ratios without depending on a promotion window or making a real ad request.
const campaign: SponsorCampaign = {
  id: 'lootbar-joint-operation-lemuen-nymph', sponsor: 'Lootbar', status: 'active',
  placements: ['home', 'header', 'support'], startAt: null, endAt: null,
  url: 'https://www.lootbar.com/shop/kukkikaze',
  image: '/favicon.ico', width: 1800, height: 400, alt: 'Page',
  mainArtwork: { image: '/favicon.ico', width: 1920, height: 640, alt: 'Main' },
  mobileArtwork: { image: '/apple-touch-icon.png', width: 900, height: 200, alt: 'Mobile' },
};

test('home sponsor keeps the full widget on desktop and opens it on demand on phones', async ({ page, isMobile }) => {
  await page.route('**/api/sponsor-campaigns', route => route.fulfill({ json: { version: 1, campaigns: [campaign] } }));
  await page.route('https://lootbar.gg/embed.html*', route => route.fulfill({ contentType: 'text/html', body: '<p>Products</p>' }));
  await page.goto('/');
  const slot = page.locator('.front-sponsored-panel');
  await expect(slot).toHaveAttribute('data-sponsor-campaign', campaign.id);
  const frame = slot.locator('iframe');
  const opener = slot.getByRole('button', { name: /LootBar/ });
  if (isMobile) {
    await expect(opener).toBeVisible();
    await expect(opener.locator('img')).toHaveAttribute('width', '900');
    await expect(frame).toHaveCount(0);
    expect((await slot.boundingBox())!.height).toBeLessThan(110);
    await opener.tap();
    await expect(slot.getByRole('dialog').getByRole('link')).toHaveAttribute('href', campaign.url!);
  }
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('src', 'https://lootbar.gg/embed.html?game=arknights&theme=dark&aff_short=kukkikaze');
  await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(frame).toHaveAttribute('credentialless', '');
  await expect(frame).toHaveCSS('height', '426px');
  if (isMobile) {
    await expect(frame).toHaveCSS('transform', 'none');
    await slot.getByRole('button', { name: 'Close LootBar' }).tap();
    await expect(frame).toHaveCount(0);
    await expect(opener).toBeFocused();
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(slot.getByRole('link')).toHaveAttribute('href', campaign.url!);
  } else {
    const panel = (await slot.boundingBox())!;
    const widget = (await frame.boundingBox())!;
    expect(widget.height).toBeLessThan(300);
    expect(widget.y - panel.y).toBeCloseTo(11, 0);
    expect(panel.y + panel.height - widget.y - widget.height).toBeCloseTo(11, 0);
    const disclosure = slot.locator('.sponsored-slot-tag:visible');
    await expect(disclosure).toHaveText('Ad');
    await expect(disclosure).toHaveCSS('padding', '4px 5px');
    await expect(disclosure).toHaveCSS('text-transform', 'none');
    await expect(opener).toHaveCount(0);
  }
});
