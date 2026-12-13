/**
 * The transports the account import runs on (yostar.ts).
 *
 * relayTransport is libcurl.js, curl and mbedTLS compiled to WebAssembly, tunnelling TCP
 * through the Wisp relay (config/relay.json; arkpedia/arkpedia-relay). TLS runs here, in the page,
 * against the real hosts' certificates (libcurl.js carries Mozilla's CA bundle), so the
 * relay forwards ciphertext it cannot read or alter. The relay answers only this site's
 * origins and connects only to the Yostar, game and Account Center hosts the import needs.
 *
 * libcurl.js (LGPL-3.0-or-later, unmodified) is about 550 KB compressed. It is loaded
 * as its own chunk the first time an import starts, never with the page.
 */
import { CLIENT_HEADERS, parseNetwork, SERVER_IDS, SERVERS, type ServerId, type Transport, type TransportRequest } from './yostar';
import relayConfig from '@/config/relay.json';
import { connectionDiagnostics, type WispDiagnosticsAPI } from './connectionDiagnostics';
import { closeRelaySession, createRelaySessionPool, type RelayWispConnection } from './relaySession';

/** Production and Preview use one fixed custom hostname on the same relay Worker.
 * Never retry sign-in against a different endpoint. */
export const RELAY_URL = relayConfig.url;

/** One browser-only public request through the import route. Skip the website cache,
 * send no code, login, cookie or account identifier, and never retry. The credentials
 * option belongs here because the Worker also imports yostar.ts to parse settings. */
export async function probeSettings(transport: Transport, server: ServerId, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const response = await transport(SERVERS[server].networkConfig, {
    method: 'GET', headers: CLIENT_HEADERS, redirect: 'manual', credentials: 'omit', signal,
  });
  if (response.status !== 200) throw new Error('Settings unavailable');
  parseNetwork(response.json);
}

interface CurlSession {
  set_connections(total: number, cached: number, perHost: number): void;
  close(): void;
  /** raw_headers: every header line as sent. A Headers object folds two Set-Cookie lines into
   *  one, and a page's own fetch never shows them at all; libcurl's response keeps them. */
  fetch(url: string, init: TransportRequest): Promise<Response & { raw_headers?: [string, string][] }>;
}
interface Libcurl {
  wisp: WispDiagnosticsAPI & { wisp_connections: Record<string, RelayWispConnection> };
  load_wasm(): Promise<void>;
  set_websocket(url: string): void;
  HTTPSession: new () => CurlSession;
}

/** Keep this page's pool below the relay's eight-stream visitor budget. The default
 * libcurl pool caches forty connections: changing regions can otherwise exhaust Wisp
 * with idle connections and refuse the next server list or TLS handshake. */
export function createRelaySession(curl: Pick<Libcurl, 'HTTPSession'>): CurlSession {
  const session = new curl.HTTPSession();
  session.set_connections(6, 4, 2);
  return session;
}

let loading: Promise<Libcurl> | null = null;
function libcurl(): Promise<Libcurl> {
  loading ??= import('libcurl.js/bundled').then(async (module) => {
    const curl = module.libcurl as Libcurl;
    await curl.load_wasm();
    const relayUrl = RELAY_URL;
    connectionDiagnostics.install(curl.wisp, relayUrl);
    curl.set_websocket(relayUrl);
    return curl;
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

const relaySessions = createRelaySessionPool(async () => {
  const curl = await libcurl();
  return { curl, session: createRelaySession(curl) };
}, ({ curl, session }) => closeRelaySession(session, curl.wisp.wisp_connections, RELAY_URL),
{ hidden: () => typeof document !== 'undefined' && document.hidden });

/** Keep the pool through a whole multi-request import or replay download. The
 * caller's finally releases it; credentials remain in the existing flow, not here. */
export const retainRelaySession = () => relaySessions.retain();

if (typeof window !== 'undefined') {
  // Hidden tabs can throttle timers. Active imports/downloads retain ownership;
  // a pending unowned request still finishes before its pool is released.
  document.addEventListener('visibilitychange', () => { if (document.hidden) void relaySessions.closeIdle(); });
  window.addEventListener('pagehide', () => { void relaySessions.closeIdle(); });
}

async function read(response: Response & { raw_headers?: [string, string][] }) {
  const text = await response.text();
  const headers = response.raw_headers ?? [...response.headers.entries()];
  try {
    return { status: response.status, json: text ? JSON.parse(text) : null, headers };
  } catch {
    // Not JSON (an error page): the flow reports the status, or the missing fields.
    return { status: response.status, json: null, headers };
  }
}

declare global {
  interface Window {
    /** A browser test's stand-in for the relay (tests/browser/account-import.spec.ts), set by
     *  its init script before the page loads, so a test drives the sign-in without Yostar, the
     *  game or the relay. The site never sets it. */
    __arkpediaImportTransport?: Transport;
  }
}

export const relayTransport: Transport = async (url, request) => {
  const stub = typeof window === 'undefined' ? undefined : window.__arkpediaImportTransport;
  const finish = connectionDiagnostics.begin(url);
  try {
    if (stub) {
      const response = await stub(url, request);
      finish({ status: response.status });
      return response;
    }
    return await relaySessions.run(async ({ session }) => {
      try {
        // The caller can cancel a settings probe while WebAssembly is still loading.
        request.signal?.throwIfAborted();
        const response = await read(await session.fetch(url, request));
        finish({ status: response.status });
        return response;
      } catch (error) { finish({ error }); throw error; }
    });
  } catch (error) {
    finish({ error });
    throw error;
  }
};

/** The page's own fetch, for same-origin metadata or a host that allows browser access. */
export const directTransport: Transport = async (url, request) => read(await fetch(url, request));

/** Public metadata uses the shared website cache. Only this harmless GET may fall back;
 *  code requests and every authenticated request keep their one encrypted route. */
export function createNetworkTransport(direct: Transport, relay: Transport): Transport {
  return async (url, request) => {
    const server = SERVER_IDS.find(id => SERVERS[id].networkConfig === url);
    if (!server || request.method !== 'GET' || request.body) throw new Error('Not a public server-list request');
    try {
      const response = await direct(`/api/account-import/network?server=${server}`, { method: 'GET', headers: {} });
      if (response.status === 200) {
        parseNetwork(response.json);
        return response;
      }
    } catch { /* A public-cache outage must not prevent an otherwise working import. */ }
    return relay(url, request);
  };
}

export const networkTransport = createNetworkTransport(directTransport, relayTransport);
