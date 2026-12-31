import packArt from '@/data/event-pack-art.json';
import { resolvePackArt } from '@/lib/events/packArt.mjs';
import { publicFileExists, servedAssetExists } from '@/lib/assets/publicAssets';
import { getMaterialIconPath } from '@/lib/operators/operatorIconPaths';
import type { EventRewardsFile } from '@/lib/events/tableRewards';
import { parseInstant } from '@/lib/time/servers.mjs';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { projectedPackName } from './projectedPackNames';
import { eventOffers, type EventOffer } from './projectedPacks';
import type { UpcomingBanner } from './pulls';
import { planningWindowEnd } from './planningWindows';
import { isPackGoodId, MAX_TOPUPS, validPackArt, validRegistration, MAX_PRICE_CENTS, type PaidPack, type PackOffer, type StorePack } from './paidPacks';

/** Global sale windows and the curated standing catalogue. A named ticket needs an exact banner
 * match in this sale window. Selectors and Kernel permits never become cash. */
export function compilePaidPacks(file: EventRewardsFile & { storePacks?: StorePack[] }, banners: readonly UpcomingBanner[],
  events: readonly ScheduleEvent[] = []): PaidPack[] {
  const calendar = new Map(events.map(event => [event.name, event]));
  const offers = new Map<string, PaidPack>();
  function add(pack: PackOffer | StorePack, listing?: EventOffer, event?: string) {
    const source = listing?.source ?? '';
    const shop = 'period' in pack ? pack : null;
    if (!validRegistration(shop?.registration)) return;
    if (/\(Free\)$/i.test(pack.name) || pack.priceUsdCents === 0) return;
    const start = parseInstant(pack.start ?? shop?.registration?.start)?.getTime() ?? (shop ? 1 : undefined);
    const end = parseInstant(pack.end)?.getTime() ?? (shop ? 8_640_000_000_000_000 : undefined);
    const topup = shop?.period === 'topup';
    const limit = topup ? MAX_TOPUPS : pack.limit ?? 1;
    if (!start || !end || end <= start || !Number.isInteger(limit) || limit < 1 || limit > MAX_TOPUPS) return;
    const id = listing?.forecastId ?? (shop ? 'store/' + pack.name : start + '/' + pack.name);
    const offer: PaidPack = { id, name: pack.name, start, end, expires: end, limit, orundum: 0, originitePrime: 0, permits: 0, tenRolls: 0 };
    if (event) offer.projectedEvent = event;
    if (listing?.previousIds) offer.previousIds = listing.previousIds;
    if (listing?.forecastId) {
      offer.predictedPricing = true;
      offer.name = projectedPackName(pack.name);
      if (offer.name !== pack.name) offer.nameCn = pack.name;
      if (event === '[Event] 恒远津梁') offer.projectedEvent = '[Event] National Library of China Crossover';
      const yuan = listing.pack.priceCny;
      if (yuan && Number.isFinite(yuan) && yuan > 0) offer.priceCny = yuan;
    }
    const promo = pack.artKey ? (packArt as Record<string, string>)[pack.artKey] : resolvePackArt(packArt, source, pack.name)?.path;
    if (process.env.NODE_ENV === 'development' && validPackArt(pack.art) && publicFileExists('/_tables' + pack.art)) {
      // A local, unpublished asset preview cannot use the production CDN pin.
      offer.art = '/_tables' + pack.art;
    } else {
      const art = [pack.art, promo].find(path => validPackArt(path) && servedAssetExists(path));
      if (art) offer.art = art;
    }
    if (!listing?.forecastId && !topup && isPackGoodId(pack.goodId)) offer.goodId = pack.goodId;
    if (topup) {
      const first = shop.firstBonus, repeat = shop.repeatBonus;
      const reset = parseInstant(shop.bonusResetAt)?.getTime();
      const nextReset = parseInstant(shop.nextBonusResetAt)?.getTime();
      if (!reset || !first || !Number.isSafeInteger(first) || repeat === undefined || !Number.isSafeInteger(repeat)
        || repeat < 0 || first <= repeat || (shop.nextBonusResetAt && (!nextReset || nextReset <= reset))) return;
      offer.topup = { first, repeat, reset, ...(nextReset ? { nextReset } : {}) };
    }
    if (shop) {
      offer.period = shop.period;
      if (shop.registration) offer.registration = shop.registration;
      if (shop.condition) offer.condition = shop.condition;
      if (shop.cardDays === 30) offer.cardDays = shop.cardDays;
      if (shop.goodIds?.length) offer.goodIds = shop.goodIds.filter(isPackGoodId);
    }
    const cents = pack.priceUsdCents;
    if (cents && Number.isInteger(cents) && cents > 0 && cents <= MAX_PRICE_CENTS) offer.priceUsdCents = cents;
    offer.contents = [];
    for (const { name, count } of pack.contents) {
      if (!Number.isSafeInteger(count) || count <= 0) continue;
      const icon = getMaterialIconPath(name);
      const hasIcon = icon && servedAssetExists(decodeURIComponent(icon));
      offer.contents.push({ name, count, ...(hasIcon ? { hasIcon: true } : {}) });
      if (name === 'Orundum') offer.orundum += count;
      else if (name === 'Originite Prime') offer.originitePrime += count;
      else {
        // A CN banner-specific permit keeps its original restriction. Only
        // an exact archived alias overlapping this sale can unlock the pulls.
        const named = listing?.forecastId && name.match(/^(.+?)(十连)?寻访凭证(?: \(ten-roll\))?$/);
        const ten = named ? !!named[2] : name.endsWith('Ten-roll Headhunting Permit');
        const unit = ten ? 'Ten-roll Headhunting Permit' : 'Headhunting Permit';
        if (!named && name !== unit && !name.endsWith(' ' + unit)) continue;
        const prefix = named ? '[Headhunting] ' + named[1] : name.slice(0, -unit.length).trim();
        if (prefix === 'Kernel' || prefix === 'Ten-roll Kernel' || prefix === 'Special') continue;
        if (prefix) {
          const banner = banners.find(row => (row.name === prefix || row.aliases?.includes(prefix))
            && row.startAt && Date.parse(row.startAt) < end && planningWindowEnd(row) > start);
          if (!banner || offer.permits && offer.banner !== banner.name) continue;
          offer.banner = banner.name;
          offer.expires = planningWindowEnd(banner);
        } else if (offer.banner) continue;
        offer.permits += count * (ten ? 10 : 1);
        if (ten) offer.tenRolls += count;
      }
    }
    if (!topup || offer.originitePrime > 0) offers.set(id, offer);
  }
  for (const [name, entry] of Object.entries(file.events)) {
    for (const listing of eventOffers(entry.groups, calendar.get(name))) add(listing.pack, listing, name);
  }
  for (const pack of file.storePacks ?? []) add(pack);
  return [...offers.values()].sort((a, b) => a.end - b.end);
}
