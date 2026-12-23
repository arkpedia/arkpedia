import type { RegionalWindow } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';
import { announcedBeforeClient, ROTATING_BANNER } from '@/lib/i18n/officialMaterial';

const SERVER_LANGUAGE = { en: 'en', jp: 'ja', kr: 'ko', cn: 'zh-CN' } as const;

/** A matched server window carries its own presentation. Keep the release's pinned copy
 *  when one exists. Older releases can still link to the publisher's original artwork. */
export function serverEventPresentation(window: RegionalWindow | undefined, server: GameServer) {
  // Keep normalized Global names and numbered pools. An announced event with its
  // own publisher artwork can replace a provisional CN title before opening.
  const announcedEvent = window?.status === 'announced' && window.art && !window.poolId;
  const name = server !== 'en' || announcedEvent ? window?.localName?.trim() || undefined : undefined;
  const art = window?.art?.path ? `/${window.art.path}` : window?.art?.url;
  return { name, art, lang: SERVER_LANGUAGE[server] };
}

/** Event banners have an explicit pool identity, or none until the client lists them
 *  (announcedBeforeClient). For a rotating pool, only use an
 *  announced Joint Operation mapped to the same canonical campaign and pool. */
export function serverBannerPresentation(window: RegionalWindow | undefined, global: RegionalWindow | undefined, server: GameServer, name: string) {
  const pool = window?.poolId?.replace(`_${server.toUpperCase()}_`, '_EN_');
  const early = server !== 'en' && announcedBeforeClient(window, global);
  const sameCampaign = server === 'en' || early || (!!pool && pool === global?.poolId);
  const eventBanner = /^(LIMITED|LINKAGE|SINGLE)_/.test(pool ?? '') || (early && !ROTATING_BANNER.test(name));
  const jointOperation = /^\[jo\] Joint Operation (\d+)$/.exec(name);
  const own = serverEventPresentation(sameCampaign && (eventBanner || (jointOperation && window?.status === 'announced')) ? window : undefined, server);
  if (!jointOperation || !own.name) return own;
  return { ...own, name: `${own.name} #${jointOperation[1]}` };
}

/** Keep the source label and the list of accepted Global announcement links in sync. */
export function globalNewsSite(source: string) {
  if (/^https:\/\/(?:www\.)?arknights\.global\/news\/\d+\/?$/.test(source)) return 'arknights.global';
  if (/^https:\/\/x\.com\/ArknightsEN\/status\/\d+\/?$/.test(source)) return 'X';
  return undefined;
}

/** An event window may come from the client tables or an official bulletin. Only link
 *  to a publisher article here. The in-game board is rendered separately. */
export function serverEventArticle(window: RegionalWindow | undefined, server: GameServer): string | undefined {
  if (!window?.timingSource) return undefined;
  const source = window.timingSource;
  if (server === 'en' && globalNewsSite(source)) return source;
  if (server === 'jp' && /^https:\/\/(?:www\.)?arknights\.jp\/news\/\d+\/?$/.test(source)) return source;
  if (server === 'kr' && /^https:\/\/cafe\.naver\.com\/(?:f-e\/cafes\/\d+\/articles\/\d+|arknightskr\/\d+)\/?$/.test(source)) return source;
  return undefined;
}
