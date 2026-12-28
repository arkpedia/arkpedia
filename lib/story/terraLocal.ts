import { terraSearchKey, TERRA_SITES, TERRA_SITE_NAMES, YAN_SCROLL } from './terraAtlas';
import type { Frame } from './terraLayout';

/** Hand-frame groups only for explicit place links. Free camera movement
 * and entry into a focused story have independent framing. */
export function previewCamera(place: string, frame: Frame, scale: number) {
  const short = frame.height < 455;
  const tight = frame.width < 670;
  const query = terraSearchKey(place);
  if (query === 'iberia') {
    const zoom = Math.max(2.1, Math.min(3.8, (frame.height - 82) / (scale * 292), (frame.width - 36) / (scale * (tight ? 146 : 284))));
    return { x: tight ? 628 : 667, y: short ? 650 : 678, zoom };
  }
  const site = TERRA_SITES.find(site => terraSearchKey(site.key) === (query === 'yan' ? 'sui' : query) || site.story === place)
    ?? TERRA_SITES.find(site => TERRA_SITE_NAMES[site.story]?.some(name => terraSearchKey(name) === query));
  if (!site) return;
  if (place !== site.story && (site.key === YAN_SCROLL || site.key === 'chernobog' || site.key === 'lungmen')) {
    const zoom = tight || short ? 2.62 : Math.max(2.1, Math.min(3.35, (frame.height - 36) / (258 * scale)));
    const x = site.key === YAN_SCROLL ? (tight ? 936 : 967) : site.key === 'lungmen' ? 801 : 725;
    const y = site.key === YAN_SCROLL ? (short ? 312 : 269) : site.key === 'lungmen' ? 234 : 189;
    return { x, y, zoom };
  }
  const zoom = Math.max(2.1, Math.min(4.7, (frame.width - 30) / (scale * 108), (frame.height - 54) / (scale * 112)));
  return { x: site.focus.x, y: site.focus.y, zoom };
}
