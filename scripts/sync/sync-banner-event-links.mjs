import fs from 'node:fs';
import { linkedBannerEvent } from '../../lib/gacha/banner-event-links.mjs';

const file = 'data/headhunting_banners.json';
const banners = JSON.parse(fs.readFileSync(file, 'utf8'));
const next = banners.map(banner => {
  const event = linkedBannerEvent(banner);
  return event && event !== banner.linked_event ? { ...banner, linked_event: event } : banner;
});
if (next.some((banner, i) => banner !== banners[i])) fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
