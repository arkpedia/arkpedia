import { eventShopId, eventShopPermitClaims, type EventShopRequest } from './eventShopClaims';
import { mailboxIds, welcomeMailClaims } from './welcomeMail';
import { formatMessage, SOURCE_LANGUAGE } from '@/lib/i18n/siteText';

/**
 * Reading a Global (Yostar) Arknights account, as the game client signs in, from the
 * reader's own browser (issue #94).
 *
 * Five requests, as ArkPRTS and Krooster make them:
 *   1. yostar/send-code   Yostar emails the reader a code.
 *   2. yostar/get-auth    the code for a Yostar token, then
 *      user/login         that token for the account's Yostar uid and access token.
 *   3. u8 getToken        those for a game token (signed, below).
 *   4. account/login      the game token for a session secret, at the game server.
 *   5. account/syncData   the account: operators, items, everything the game shows.
 *
 * Then, apart from the game, the reader's headhunting history (readPulls): Yostar's
 * Account Center keeps it, signed in with the step 2 code token, as ArkPRTS's successors
 * (myrtle) read it.
 *
 * The SDK advertises CORS preflight headers but rejects website Origins in its
 * application response (verified 2026-10-17). It, the game token exchange, the game
 * server and Account Center use the Wisp relay (account-import/relay.ts), which carries TLS it cannot
 * read: the TLS runs in the page. Nothing here keeps anything. The email, the code and
 * every token live in the caller's memory for the length of one import.
 *
 * Every request goes through a Transport, so the tests drive the whole flow without a
 * network (scripts/tests/test-account-import.ts).
 */

export interface TransportRequest {
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
  /** A code request must not follow a redirect and then mistake its connect failure for no delivery. */
  redirect?: 'manual';
  /** The opt-in public relay check carries no session and ends on cancel or timeout. */
  credentials?: 'omit';
  signal?: AbortSignal;
  /** The page's own fetch only (the relay keeps no cache): 'no-cache' asks the server every time. */
  cache?: 'no-cache';
}
export interface TransportResponse {
  status: number;
  json: unknown;
  /** Every header as sent, a name once per line (two Set-Cookie lines stay two). */
  headers?: [string, string][];
}
export type Transport = (url: string, request: TransportRequest) => Promise<TransportResponse>;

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

/** The step a request belongs to, so a failure can say which one failed. */
export type ImportStep = 'send-code' | 'sign-in' | 'network' | 'game-token' | 'game-login' | 'account' | 'pulls';

/**
 * What an import failure says, by kind. The Import dialog words each through its catalogue
 * (components/account-import/strings.ts `failure.*`); the English here is the error's own
 * message, and test-site-text keeps the two the same. `{detail}` is what a lower layer said (a
 * connection error, the game's server list), passed on as it came.
 */
export const IMPORT_FAILURES = {
  codeLimit: 'Yostar is limiting email-code requests. Please wait at least 1 minute before trying again; Yostar may need longer. You can still try a code already received for this account and server.',
  unreachable: 'could not reach {host}: {detail}',
  http: '{host} answered HTTP {status}',
  refused: 'Yostar refused {path}: {detail}',
  refusedCode: 'Yostar refused {path}: code {code}',
  connection: 'Could not connect to Yostar. Please wait 1 minute and try again. (Connection error {code}.)',
  unconfirmed: 'The code request could not be confirmed. Check your email before requesting another code, and wait at least 1 minute before trying again. ({detail})',
  noToken: 'Yostar accepted the code but sent no token',
  noAccount: 'Yostar signed in but sent no account',
  serverList: 'the game\'s server list could not be read: {detail}',
  tokenRefused: 'the game refused the Yostar sign-in (result {result})',
  version: 'the game\'s version could not be read: {detail}',
  loginRefused: 'the game server refused the login (result {result})',
  noUser: 'the game server sent no account (result {result})',
  centerUnreachable: 'could not reach the Account Center: {detail}',
  centerHttp: 'the Account Center answered HTTP {status}',
  centerNoSession: 'the Account Center did not sign in (no session)',
  pullsUnreadable: 'the pull history could not be read: {detail}',
  pullsHttp: 'the Account Center answered HTTP {status} for the pull history',
  pullsMissing: 'the Account Center sent no pull history',
} as const;
export type ImportFailure = keyof typeof IMPORT_FAILURES;
/** A failure's kind and values; `inner` is the failure an `unconfirmed` one wraps, worded in its place. */
export interface ImportSaid { kind: ImportFailure; params: Record<string, string | number>; inner?: ImportError }

export class ImportError extends Error {
  constructor(readonly step: ImportStep, message: string, readonly connectionCode?: number, readonly said?: ImportSaid) {
    super(message);
    this.name = 'ImportError';
  }
}

/** An ImportError of one kind: its message is the kind's English with the values in. */
function importError(step: ImportStep, kind: ImportFailure, params: Record<string, string | number> = {}, connectionCode?: number, inner?: ImportError): ImportError {
  return new ImportError(step, formatMessage(IMPORT_FAILURES[kind], params, SOURCE_LANGUAGE), connectionCode, { kind, params, ...(inner ? { inner } : {}) });
}
const said = (error: unknown) => (error instanceof Error ? error.message : String(error));

// What the Android client sends; the game server and the token exchange expect it.
const CLIENT_HEADERS = {
  'Content-Type': 'application/json',
  'X-Unity-Version': '2017.4.39f1',
  'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 11; KB2000 Build/RP1A.201005.001)',
};
// The keys the client signs its requests with, public in every open client (ArkPRTS).
const YOSTAR_SIGN_SALT = '886c085e4a8d30a703367b120dd8353948405ec2';
const U8_SIGN_KEY = '91240f70c09a08a6bc72af1a5c8d4670';
// The Yostar channel's id at the game token exchange.
const YOSTAR_CHANNEL = '3';

/** MD5 of a string's UTF-8 bytes, as lower-case hex. WebCrypto has no MD5, and the
 *  Yostar header signature is one. */
export function md5(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const length = ((bytes.length + 8) >>> 6) + 1;
  const words = new Uint32Array(length * 16);
  for (let i = 0; i < bytes.length; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
  words[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
  words[length * 16 - 2] = (bytes.length * 8) >>> 0;
  words[length * 16 - 1] = Math.floor(bytes.length / 0x20000000);
  const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const constants = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let block = 0; block < words.length; block += 16) {
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = round === 0 ? i : round === 1 ? (5 * i + 1) % 16 : round === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const sum = (a + f + constants[i] + words[block + g]) >>> 0;
      const shift = shifts[round * 4 + (i % 4)];
      [a, d, c] = [d, c, b];
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    [a0, b0, c0, d0] = [(a0 + a) >>> 0, (b0 + b) >>> 0, (c0 + c) >>> 0, (d0 + d) >>> 0];
  }
  return [a0, b0, c0, d0].map((word) => Array.from({ length: 4 }, (_, i) => ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')).join('')).join('');
}

/** The Authorization header of a yostarplat.com request: a head the client describes
 *  itself with, signed over the body. */
export function yostarHeaders(body: string, server: ServerId, deviceId: string, now: number): Record<string, string> {
  const { pid, lang } = SERVERS[server];
  const head = {
    PID: pid, Channel: 'googleplay', Platform: 'android', Version: '4.10.0', GVersionNo: '2000112', GBuildNo: '',
    Lang: lang, DeviceID: deviceId, DeviceModel: 'F9', UID: '', Token: '', Time: Math.floor(now / 1000),
  };
  const sign = md5(JSON.stringify(head) + body + YOSTAR_SIGN_SALT).toUpperCase();
  return { ...CLIENT_HEADERS, Authorization: JSON.stringify({ Head: head, Sign: sign }) };
}

/** The token exchange's signature: HMAC-SHA1 over the fields as a query string, in key order. */
export async function u8Sign(fields: Record<string, string | number>): Promise<string> {
  const query = new URLSearchParams(Object.keys(fields).sort().map((key) => [key, String(fields[key])])).toString();
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(U8_SIGN_KEY), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(query));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const object = (value: unknown): Record<string, any> => (value && typeof value === 'object' ? value as Record<string, any> : {});

async function post(transport: Transport, step: ImportStep, url: string, headers: Record<string, string>, body: unknown) {
  let response: TransportResponse;
  try {
    response = await transport(url, { method: 'POST', headers, body: JSON.stringify(body), ...(step === 'send-code' ? { redirect: 'manual' as const } : {}) });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = /^Request failed with error code (\d+):/.exec(message);
    throw importError(step, 'unreachable', { host: new URL(url).host, detail: message }, code ? Number(code[1]) : undefined);
  }
  if (response.status === 429 && step === 'send-code') throw importError(step, 'codeLimit');
  if (response.status < 200 || response.status >= 300) throw importError(step, 'http', { host: new URL(url).host, status: response.status });
  return object(response.json);
}

/** A yostarplat.com call, which answers {Code: 200, Data} or another Code with a Msg. */
async function yostar(transport: Transport, step: ImportStep, server: ServerId, path: string, body: unknown, deviceId: string, now: () => number) {
  const text = JSON.stringify(body);
  const answer = await post(transport, step, `${SERVERS[server].yostar}/${path}`, yostarHeaders(text, server, deviceId, now()), body);
  if (answer.Code !== 200 && step === 'send-code' && typeof answer.Msg === 'string'
    && /邮件发送频率上限|too many requests/i.test(answer.Msg)) throw importError(step, 'codeLimit');
  if (answer.Code !== 200) throw answer.Msg != null ? importError(step, 'refused', { path, detail: String(answer.Msg) }) : importError(step, 'refusedCode', { path, code: String(answer.Code) });
  return object(answer.Data);
}

export interface FlowOptions {
  transport: Transport;
  server: ServerId;
  /** One random id for the whole import, as one device signing in. */
  deviceId: string;
  now?: () => number;
}

/** Step 1: Yostar emails the code. Only curl's DNS/connect failures (6/7) establish
 * that no HTTP request reached Yostar. Retry those once, on the same route/device.
 * Timeouts, dropped replies, HTTP errors and provider refusals may follow delivery:
 * never replay those. Rebuild the signed timestamp for the second attempt. */
export async function sendCode({ transport, server, deviceId, now = Date.now }: FlowOptions, email: string, onRetry?: () => void): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await yostar(transport, 'send-code', server, 'yostar/send-code', { Account: email, Randstr: '', Ticket: '' }, deviceId, now);
      return;
    } catch (error) {
      const connection = error instanceof ImportError && (error.connectionCode === 6 || error.connectionCode === 7);
      if (connection && attempt === 0) {
        onRetry?.();
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      if (connection) throw importError('send-code', 'connection', { code: error.connectionCode! }, error.connectionCode);
      if (error instanceof ImportError && (error.connectionCode !== undefined || error.said?.kind === 'unreachable' || (error.said?.kind === 'http' && /^5\d\d$/.test(String(error.said.params.status))))) {
        throw importError('send-code', 'unconfirmed', { detail: error.message }, error.connectionCode, error);
      }
      throw error;
    }
  }
}

export interface YostarAccount {
  uid: string;
  token: string;
  /** The emailed code's token (yostar/get-auth), which the Account Center signs in with. */
  authToken: string;
}

/** Step 2: the emailed code for the account's Yostar uid and access token. */
export async function signIn({ transport, server, deviceId, now = Date.now }: FlowOptions, email: string, code: string): Promise<YostarAccount> {
  const auth = await yostar(transport, 'sign-in', server, 'yostar/get-auth', { Account: email, Code: code }, deviceId, now);
  if (typeof auth.Token !== 'string') throw importError('sign-in', 'noToken');
  const login = await yostar(transport, 'sign-in', server, 'user/login', {
    CheckAccount: 0,
    Geetest: { CaptchaID: null, CaptchaOutput: null, GenTime: null, LotNumber: null, PassToken: null },
    OpenID: email, Secret: '', Token: auth.Token, Type: 'yostar', UserName: email,
  }, deviceId, now);
  const user = object(login.UserInfo);
  if (user.ID == null || typeof user.Token !== 'string') throw importError('sign-in', 'noAccount');
  return { uid: String(user.ID), token: user.Token, authToken: auth.Token };
}

/** Where the game's token exchange, game server and version file are. */
export interface Network {
  u8: string;
  gs: string;
  hv: string;
}

/** Read the public server-list response, shared by the browser and its public cache. */
export function parseNetwork(value: unknown): Network {
  const content = JSON.parse(object(value).content);
  const network = content.configs?.[content.funcVer]?.network;
  if (!network?.u8 || !network?.gs || !network?.hv) throw new Error('missing u8, gs or hv');
  for (const key of ['u8', 'gs', 'hv'] as const) {
    if (typeof network[key] !== 'string') throw new Error(`invalid ${key}`);
    const url = new URL(network[key]);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error(`invalid ${key}`);
  }
  return { u8: network.u8, gs: network.gs, hv: network.hv };
}

/** One public request through the import route, without consulting the website
 * cache or sending a code, login, cookie or account identifier. Never retry. */
export async function probeSettings(transport: Transport, server: ServerId, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const response = await transport(SERVERS[server].networkConfig, {
    method: 'GET', headers: CLIENT_HEADERS, redirect: 'manual', credentials: 'omit', signal,
  });
  if (response.status !== 200) throw new Error('Settings unavailable');
  parseNetwork(response.json);
}

/** The game's public server list. The page uses Arkpedia's short-lived public cache,
 *  falling back to the encrypted relay for this GET only if the cache is unavailable. */
export async function readNetwork(transport: Transport, server: ServerId): Promise<Network> {
  try {
    let response: TransportResponse | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        response = await transport(SERVERS[server].networkConfig, { method: 'GET', headers: CLIENT_HEADERS });
      } catch (error) {
        // Only this public GET is replayed. A temporary TCP/DNS failure through Wisp
        // (curl 7 in particular) must not spend an email code or replay a login POST.
        const transient = error instanceof Error && /Request failed with error code (6|7|28|52|55|56):/.test(error.message);
        if (!transient || attempt === 2) throw error;
      }
      if (response && ![502, 503, 504].includes(response.status)) break;
      if (attempt === 2) throw new Error(`server list returned HTTP ${response!.status}`);
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 300 : 900));
      response = undefined;
    }
    if (response!.status !== 200) throw new Error(`server list returned HTTP ${response!.status}`);
    return parseNetwork(response!.json);
  } catch (error) {
    throw importError('network', 'serverList', { detail: said(error) });
  }
}

export interface AccountOptions {
  transport: Transport;
  /** For the game's version file, which allows any origin and is not on the relay's
   *  list: the page's own fetch. */
  direct: Transport;
  deviceId: string;
  network: Network;
  /** Told as each step starts, for a progress list. */
  onStep?: (step: ImportStep) => void;
  /** Optional in-memory continuation. Never serialize or upload this capability. */
  onReplaySession?: (session: ReplaySession) => void;
  /** One count-only social request during a manual import; failure never breaks the import. */
  readFriendSlots?: boolean;
  /** Read retained Global newbie mail without receiving, deleting or changing it. */
  readWelcomeMail?: boolean;
  /** Public current-shop IDs; invoked only when syncData contains shop records. */
  eventShops?: () => Promise<readonly EventShopRequest[]>;
}

export interface ReplaySession { uid: string; readReplay: (stageId: string) => Promise<string> }
export class ReplayRequestError extends Error {
  constructor(message: string, readonly retryAfter = 60, readonly reconnect = true) { super(message); }
}

/** Reads only saved replays; there is deliberately no generic authenticated request API. */
export function createReplaySession(transport: Transport, gs: string, uid: string, secret: string, lastSequence = 2): ReplaySession {
  let sequence = lastSequence, busy = false, valid = true;
  return { uid, async readReplay(stageId) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(stageId)) throw new Error('Invalid stage.');
    if (!valid) throw new ReplayRequestError('Import your game account again to reconnect.');
    if (busy) throw new ReplayRequestError('Another replay request is running.');
    busy = true;
    try {
      // Replay retrieval uses quest even for camp_ (Annihilation) stages.
      // The Global game server has no campaign/getBattleReplay route (HTTP 404).
      const response = await transport(`${gs}/quest/getBattleReplay`, {
        method: 'POST', headers: { ...CLIENT_HEADERS, secret, uid, seqnum: String(++sequence) }, body: JSON.stringify({ stageId }),
      });
      if (response.status === 429) {
        const header = response.headers?.find(([name]) => name.toLowerCase() === 'retry-after')?.[1];
        const seconds = header && /^\d+$/.test(header) ? Number(header) : header ? Math.ceil((Date.parse(header) - Date.now()) / 1000) : 60;
        throw new ReplayRequestError('Yostar asked us to wait. Import again after the cooldown to resume.', Number.isFinite(seconds) ? Math.max(60, seconds) : 60);
      }
      const data = object(response.json);
      if (response.status !== 200) {
        const status = Number.isInteger(response.status) && response.status >= 100 && response.status <= 599 ? ` (HTTP ${response.status})` : '';
        throw new ReplayRequestError(`The auto-deploy request for ${stageId} failed${status}. Import again before resuming.`);
      }
      if (data.result !== undefined && data.result !== 0) {
        // Expose only a bounded numeric code, never provider messages or response bodies.
        const result = Number.isSafeInteger(data.result) && Math.abs(data.result) <= 999999 ? ` (result ${data.result})` : '';
        throw new ReplayRequestError(`The game refused the auto-deploy request${result}. Import again before resuming.`);
      }
      if (typeof data.battleReplay !== 'string') {
        throw new ReplayRequestError('The game response contained no auto-deploy. Import again before resuming.');
      }
      return data.battleReplay;
    } catch (error) {
      // An uncertain response may have consumed the sequence number. Never relogin/retry automatically.
      valid = false;
      throw error instanceof ReplayRequestError ? error : new ReplayRequestError('The replay connection stopped. Import again to resume; saved auto-deploys are safe.');
    } finally { busy = false; }
  } };
}

/** Steps 3 to 5: the account's game data, as syncData sends it (its `user`). */
export async function readAccount({ transport, direct, deviceId, network, onStep = () => {}, onReplaySession, readFriendSlots = false, readWelcomeMail = false, eventShops }: AccountOptions, account: YostarAccount): Promise<Record<string, any>> {
  onStep('game-token');
  const fields: Record<string, string | number> = {
    appId: '1', platform: 1, channelId: YOSTAR_CHANNEL, subChannel: YOSTAR_CHANNEL, worldId: YOSTAR_CHANNEL,
    extension: JSON.stringify({ type: 1, uid: account.uid, token: account.token }),
    deviceId, deviceId2: '', deviceId3: '',
  };
  const u8 = await post(transport, 'game-token', `${network.u8}/user/v1/getToken`, CLIENT_HEADERS, { ...fields, sign: await u8Sign(fields) });
  if (u8.result !== 0 || typeof u8.token !== 'string') throw importError('game-token', 'tokenRefused', { result: String(u8.result ?? 'none') });

  onStep('game-login');
  let version: Record<string, any>;
  try {
    /* Asked of the server every time. The file sends no cache headers, only Last-Modified, so a
       browser may reuse its copy for a tenth of the file's age: a reader who imported the week
       before a patch kept sending the old clientVersion for about a day after it, and the game
       refused every login (result 4) until the copy expired (Brave on Android, 2026-10-29).
       With its ETag an unchanged file costs a 304. */
    version = object((await direct(network.hv.replace('{0}', 'Android'), { method: 'GET', headers: {}, cache: 'no-cache' })).json);
  } catch (error) {
    throw importError('game-login', 'version', { detail: said(error) });
  }
  const login = await post(transport, 'game-login', `${network.gs}/account/login`, { ...CLIENT_HEADERS, secret: '', seqnum: '1', uid: String(u8.uid) }, {
    platform: 1, networkVersion: '1', assetsVersion: version.resVersion, clientVersion: version.clientVersion,
    token: u8.token, uid: String(u8.uid), deviceId, deviceId2: '', deviceId3: '',
  });
  if (login.result !== 0 || typeof login.secret !== 'string') throw importError('game-login', 'loginRefused', { result: String(login.result ?? 'none') });

  onStep('account');
  const data = await post(transport, 'account', `${network.gs}/account/syncData`, { ...CLIENT_HEADERS, secret: login.secret, seqnum: '2', uid: String(login.uid) }, { platform: 1 });
  if (data.result !== 0 || !data.user) throw importError('account', 'noUser', { result: String(data.result ?? 'none') });
  const user=object(data.user);
  let sequence = 2, replayAvailable = true, socialAvailable = true;
  if(readFriendSlots){
    try {
      const friends=await post(transport,'account',`${network.gs}/social/getSortListInfo`,{...CLIENT_HEADERS,secret:login.secret,seqnum:String(++sequence),uid:String(login.uid)},{type:1,sortKeyList:['level','infoShare'],param:{}});
      // Never retain friends' IDs, aliases or profiles; only the returned list length.
      if(Array.isArray(friends.result)&&friends.result.length<=1000) user.social={...object(user.social??{}),arkpediaFriendCount:friends.result.length};
    }catch{ socialAvailable = false; /* Unknown capacity stays unknown. The account import still succeeds. */ }
  }
  if (readWelcomeMail) {
    try {
      if (!socialAvailable) throw new Error('Optional account read unavailable');
      // Read-only mailbox routes. Never call receiveMail/receiveAllMail or any removal route.
      const read = (path: string, body: Record<string, unknown>) => post(transport, 'account', `${network.gs}/mail/${path}`,
        { ...CLIENT_HEADERS, secret: login.secret, seqnum: String(++sequence), uid: String(login.uid) }, body);
      const meta = await read('getMetaInfoList', { from: Math.floor(Date.now() / 1000) });
      const ids = mailboxIds(meta.result);
      if (!ids) throw new Error('Unsupported mailbox metadata');
      const rows: unknown[] = [];
      for (let offset = 0; offset < Math.max(ids.mailIdList.length, ids.sysMailIdList.length); offset += 50) {
        const batch = await read('listMailBox', { mailIdList: ids.mailIdList.slice(offset, offset + 50), sysMailIdList: ids.sysMailIdList.slice(offset, offset + 50) });
        if (batch.result !== undefined && batch.result !== 0 || !Array.isArray(batch.mailList) || batch.mailList.length > 100) throw new Error('Unsupported mailbox response');
        rows.push(...batch.mailList);
      }
      user.arkpediaMailClaims = welcomeMailClaims(rows);
      user.arkpediaMailStatus = { status: 'read', retained: rows.length };
    } catch {
      // Keep the successful account snapshot. An uncertain optional read is never retried,
      // and its session is not handed to the replay queue with a guessed sequence number.
      replayAvailable = false;
      user.arkpediaMailStatus = { status: 'unavailable', retained: 0 };
    }
  }
  if (eventShops && user.tshop && typeof user.tshop === 'object' && !Array.isArray(user.tshop) && replayAvailable && socialAvailable) {
    let shops: readonly EventShopRequest[] = [];
    try { shops = (await eventShops()).filter(shop => shop && eventShopId(shop.shopId) && eventShopId(`shop_${shop.eventId}`) && Object.hasOwn(user.tshop, shop.shopId)).slice(0, 8); } catch { /* No catalogue discovery: preserve unknown claims. */ }
    const claims: Record<string, number> = {};
    for (const { shopId, eventId } of shops) {
      try {
        const catalogue = await post(transport, 'account', `${network.gs}/templateShop/getGoodList`,
          { ...CLIENT_HEADERS, secret: login.secret, seqnum: String(++sequence), uid: String(login.uid) }, { shopId });
        const amount = eventShopPermitClaims(shopId, user.tshop[shopId], catalogue);
        if (amount !== null) claims[eventId] = amount;
        else { replayAvailable = false; break; }
      } catch {
        // A lost response may consume a sequence. Do not retry or hand off this session.
        replayAvailable = false;
        break;
      }
    }
    if (Object.keys(claims).length) user.arkpediaEventPermits = claims;
  }
  if (onReplaySession && replayAvailable && login.uid != null) onReplaySession(createReplaySession(transport, network.gs, String(login.uid), login.secret, sequence));
  return user;
}

/* Yostar's Account Center, where the reader's headhunting history is (Game Info > Headhunting
   History): each server's own (SERVERS accountCenter). It sends no CORS headers, so it is reached
   through the relay like the game. */
const PULL_PAGE = 50;
/** 10,000 pulls: more than 90 days can hold. A list that never ends does not hold the import. */
const MAX_PULL_PAGES = 200;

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

const ID = /^[\w-]{1,80}$/;
const text = (value: unknown) => (typeof value === 'string' && value.length <= 200 ? value : null);

/** A row the Account Center sent, or null for anything that is not one. */
export function pullRow(value: unknown): PullRow | null {
  const row = object(value);
  const at = unixSeconds(Number(row.at));
  if (!Number.isInteger(at) || at <= 0 || typeof row.poolId !== 'string' || !ID.test(row.poolId) || typeof row.charId !== 'string' || !ID.test(row.charId)) return null;
  const star = Number(row.star);
  return { at, poolId: row.poolId, poolName: text(row.poolName), charId: row.charId, charName: text(row.charName), star: Number.isInteger(star) && star >= 1 && star <= 6 ? star : null };
}

/** The session cookies a response set, as a Cookie header, or null without both. */
export function sessionCookie(headers: [string, string][] = []): string | null {
  const cookies = new Map<string, string>();
  for (const [name, value] of headers) {
    if (name.toLowerCase() !== 'set-cookie') continue;
    const [pair] = value.split(';');
    const at = pair.indexOf('=');
    if (at > 0) cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
  }
  const id = cookies.get('YSSID'), sig = cookies.get('YSSID.sig');
  return id && sig ? `YSSID=${id}; YSSID.sig=${sig}` : null;
}

/**
 * The reader's pulls, newest first, as the server's Account Center keeps them: the last 90 days,
 * and on Global nothing before 2025-12-11. Signs in with the code token from signIn, then reads
 * the list a page at a time. Throws an ImportError ('pulls') when either fails; the caller decides
 * whether that stops anything (the account page does not). The game's key there is "ark" on
 * Global; JP's and KR's are taken to be the same until an import from each says otherwise.
 */
export async function readPulls(transport: Transport, server: ServerId, email: string, account: YostarAccount): Promise<PullRow[]> {
  const fail = (kind: ImportFailure, params: Record<string, string | number> = {}): never => { throw importError('pulls', kind, params); };
  const center = SERVERS[server].accountCenter;
  const site = { Accept: 'application/json, text/plain, */*', Lang: 'en', Origin: center, Referer: `${center}/login` };
  let login: TransportResponse;
  try {
    login = await transport(`${center}/api/user/login`, { method: 'POST', headers: { ...site, 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'yostar', token: account.authToken, openId: email, account: email, checkAccount: false }) });
  } catch (error) {
    return fail('centerUnreachable', { detail: said(error) });
  }
  if (login.status < 200 || login.status >= 300) fail('centerHttp', { status: login.status });
  const cookie = sessionCookie(login.headers) ?? fail('centerNoSession');
  const rows: PullRow[] = [];
  for (let index = 1; index <= MAX_PULL_PAGES; index++) {
    let page: TransportResponse;
    try {
      page = await transport(`${center}/api/game/gachas?key=ark&index=${index}&size=${PULL_PAGE}`, { method: 'GET', headers: { ...site, Cookie: cookie } });
    } catch (error) {
      return fail('pullsUnreadable', { detail: said(error) });
    }
    if (page.status < 200 || page.status >= 300) fail('pullsHttp', { status: page.status });
    const data = object(object(page.json).data);
    if (!Array.isArray(data.rows)) fail('pullsMissing');
    for (const value of data.rows as unknown[]) {
      const row = pullRow(value);
      if (row) rows.push(row);
    }
    if (data.rows.length < PULL_PAGE) break;
  }
  return rows;
}
