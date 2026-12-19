/** Server and pull data shared by the site and the on-demand game import. */

/**
 * The servers this reads: Yostar's three, which differ only in these values. JP's and KR's are
 * what ArkPRTS sends for them (auth.py, network.py), checked against the servers on 2026-10-06:
 * each network config answers with its game server, every version file allows any origin, and
 * KR signs in at JP's host (kr-sdk-api.yostarplat.com has no address). Each has its own Account
 * Center for the pull history (account.yostar.co.jp and account.yostar.kr run the same site as
 * account.yo-star.com, with the same user/login and game/gachas calls).
 */
export const SERVERS = {
  en: {
    label: 'Global',
    yostar: 'https://en-sdk-api.yostarplat.com',
    pid: 'US-ARKNIGHTS',
    lang: 'en',
    networkConfig: 'https://ak-conf.arknights.global/config/prod/official/network_config',
    accountCenter: 'https://account.yo-star.com',
  },
  jp: {
    label: 'Japan',
    yostar: 'https://jp-sdk-api.yostarplat.com',
    pid: 'JP-AK',
    lang: 'jp',
    networkConfig: 'https://ak-conf.arknights.jp/config/prod/official/network_config',
    accountCenter: 'https://account.yostar.co.jp',
  },
  kr: {
    label: 'Korea',
    yostar: 'https://jp-sdk-api.yostarplat.com',
    pid: 'KR-ARKNIGHTS',
    lang: 'ko',
    networkConfig: 'https://ak-conf.arknights.kr/config/prod/official/network_config',
    accountCenter: 'https://account.yostar.kr',
  },
} as const;
export type ServerId = keyof typeof SERVERS;
export const SERVER_IDS = Object.keys(SERVERS) as ServerId[];
/** Whether a stored value names one of SERVERS. */
export const isServerId = (value: unknown): value is ServerId => typeof value === 'string' && Object.hasOwn(SERVERS, value);

/** The Account Center gives a pull's time in milliseconds (1_790_000_000_000), which read as
 *  seconds put it in the year 58679; seconds, as the history keeps them. A value that is already
 *  seconds (below 10^11, the year 5138) is kept. */
export function unixSeconds(value: number): number {
  return value >= 1e11 ? Math.floor(value / 1000) : value;
}

/** One pull as the Account Center lists it: when (Unix seconds; every pull of a ten-pull has the
 *  same), on which pool, and who. Its rarity and names are its own, and can be stale: the account
 *  page reads the rarity from the id map first. */
export interface PullRow {
  at: number;
  poolId: string;
  poolName: string | null;
  charId: string;
  charName: string | null;
  star: number | null;
}
