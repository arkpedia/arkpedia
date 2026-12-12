import assert from 'node:assert/strict';
import { test } from 'node:test';
import pkg from '../../package.json';
import { createConnectionDiagnostics } from '../../lib/account-import/connectionDiagnostics';
import { probeSettings } from '../../lib/account-import/relay';
import { SERVER_IDS, SERVERS } from '../../lib/account-import/yostar';

function fixture() {
  class Connection {
    wisp_url = 'wss://relay.invalid/wisp/';
    connected = false;
    ws = new EventTarget();
    active_streams: Record<string, { hostname: string; port: number }> = {};
    constructor() { this.connect_ws(); }
    connect_ws() {}
    create_stream(hostname: string, port: number) { const stream = { hostname, port }; this.active_streams[Object.keys(this.active_streams).length] = stream; return stream; }
    close_stream(_stream: { hostname: string; port: number }, _reason: number) {}
    on_ws_close() { this.connected = false; }
  }
  const diagnostic = createConnectionDiagnostics();
  const api = { WispConnection: Connection, wisp_connections: {} as Record<string, Connection> };
  diagnostic.install(api, 'wss://relay.invalid/wisp/');
  const finish = diagnostic.begin('https://en-sdk-api.yostarplat.com/yostar/send-code?email=DO-NOT-EXPORT');
  const conn = new Connection();
  api.wisp_connections[conn.wisp_url] = conn;
  const fail = () => finish({ error: new Error('Request failed with error code 7: secret@example.invalid CODE-123 TOKEN-123') });
  return { diagnostic, api, conn, fail, finish, report: () => JSON.parse(diagnostic.snapshot()).attempts.at(-1) };
}
test('a blocked WebSocket or lost relay connection is browser-to-relay, including before handshake', () => {
  for (const lost of ['error', 'close']) {
    const { conn, fail, report } = fixture();
    if (lost === 'error') conn.ws.dispatchEvent(new Event('error')); else conn.on_ws_close();
    fail();
    assert.equal(report().leg, 'browser-to-relay');
    assert.equal(report().relayHandshake, false);
    assert.equal(report().curlCode, 7);
  }
});
test('explicit upstream Wisp failures and relay policy have distinct diagnoses', () => {
  for (const [reason, leg] of [[3, 'relay-to-upstream'], [66, 'relay-to-upstream'], [67, 'relay-to-upstream'], [68, 'relay-to-upstream'], [71, 'relay-to-upstream'], [65, 'relay-policy'], [72, 'relay-policy'], [73, 'relay-policy']] as const) {
    const { conn, fail, report } = fixture();
    conn.connected = true;
    const stream = conn.create_stream('en-sdk-api.yostarplat.com', 443);
    conn.close_stream(stream, reason);
    fail();
    assert.equal(report().leg, leg);
    assert.equal(report().wispReason, reason);
    assert.equal(report().relayHandshake, true);
  }
});
test('handshake alone, unrelated streams, unknown codes and concurrent same-host requests remain unknown', () => {
  for (const kind of ['handshake', 'unrelated', 'unknown', 'concurrent']) {
    const { diagnostic, conn, fail, report } = fixture();
    conn.connected = true;
    const second = kind === 'concurrent' ? diagnostic.begin('https://en-sdk-api.yostarplat.com/user/login') : null;
    const stream = conn.create_stream(kind === 'unrelated' ? 'account.yo-star.com' : 'en-sdk-api.yostarplat.com', 443);
    if (kind !== 'handshake') conn.close_stream(stream, kind === 'unknown' ? 255 : 68);
    fail();
    assert.equal(report().leg, 'unknown', kind);
    second?.({ status: 200 });
  }
});
test('socket loss takes precedence over synthetic upstream close; TLS has its own category', () => {
  const a = fixture();
  a.conn.connected = true;
  const stream = a.conn.create_stream('en-sdk-api.yostarplat.com', 443);
  a.conn.on_ws_close();
  a.conn.close_stream(stream, 3);
  a.fail();
  assert.equal(a.report().leg, 'browser-to-relay');
  const b = fixture();
  b.conn.connected = true;
  b.conn.create_stream('en-sdk-api.yostarplat.com', 443);
  b.finish({ error: new Error('Request failed with error code 60: certificate failed') });
  assert.equal(b.report().leg, 'tls');
});
test('privacy uses an allow-listed bounded schema rather than redacting arbitrary text', () => {
  const { diagnostic, fail } = fixture();
  fail();
  for (let i = 0; i < 20; i++) diagnostic.begin('https://USER:PASS@secret.invalid/private?token=TOKEN')({ error: new Error('secret@example.invalid CODE TOKEN') });
  const raw = diagnostic.snapshot();
  for (const secret of ['secret', 'DO-NOT-EXPORT', '123', 'TOKEN', 'USER', 'PASS', 'https:', 'email', 'headers', 'body']) assert.ok(!raw.includes(secret), secret);
  const data = JSON.parse(raw);
  assert.deepEqual(Object.keys(data), ['version', 'transport', 'attempts']);
  assert.equal(data.attempts.length, 12);
  assert.deepEqual(Object.keys(data.attempts[0]), ['destination', 'outcome', 'leg', 'relayHandshake', 'elapsedMs']);
  diagnostic.clear();
  assert.equal(diagnostic.snapshot(), '');
});
test('HTTP refusals remain upstream responses; finishing twice and duplicate installation do not duplicate reports', () => {
  const { diagnostic, api, finish, report } = fixture();
  diagnostic.install(api, 'wss://relay.invalid/wisp/');
  finish({ status: 429 });
  finish({ error: new Error('Request failed with error code 7: ignored') });
  assert.equal(report().leg, 'none');
  assert.equal(report().httpStatus, 429);
  assert.equal(JSON.parse(diagnostic.snapshot()).attempts.length, 1);
});

test('cached streams are observed conservatively and idle unrelated streams cannot label a request', () => {
  const { diagnostic, conn, api, finish } = fixture();
  finish({ status: 200 });
  conn.connected = true;
  const cached = conn.create_stream('en-sdk-api.yostarplat.com', 443);
  const done = diagnostic.begin('https://en-sdk-api.yostarplat.com/yostar/send-code');
  conn.close_stream(cached, 68);
  done({ error: new Error('Request failed with error code 7: failed') });
  assert.equal(JSON.parse(diagnostic.snapshot()).attempts.at(-1).leg, 'unknown');
  // Two pooled streams cannot be mapped to the current request without HTTP inspection.
  conn.create_stream('en-sdk-api.yostarplat.com', 443);
  const ambiguous = diagnostic.begin('https://en-sdk-api.yostarplat.com/yostar/send-code');
  conn.close_stream(cached, 68);
  ambiguous({ error: new Error('Request failed with error code 7: failed') });
  assert.equal(JSON.parse(diagnostic.snapshot()).attempts.at(-1).leg, 'unknown');
  assert.equal(api.wisp_connections[conn.wisp_url], conn);
});

test('missing dependency hooks leave transport diagnostics unknown without interrupting requests', () => {
  const diagnostic = createConnectionDiagnostics();
  diagnostic.install({} as Parameters<typeof diagnostic.install>[0], 'wss://relay.invalid/wisp/');
  diagnostic.begin('https://en-sdk-api.yostarplat.com/')({ error: new Error('Request failed with error code 7: failed') });
  assert.equal(JSON.parse(diagnostic.snapshot()).attempts[0].leg, 'unknown');
});

test('a token HTTP error makes the opt-in report available without claiming relay failure', () => {
  const diagnostic = createConnectionDiagnostics();
  diagnostic.begin('https://ak-conf.arknights.global/settings')({ status: 200 });
  assert.equal(diagnostic.problemSnapshot(), '');
  diagnostic.begin('https://as.arknights.global/u8/user/v1/getToken?private')({ status: 400 });
  const report = diagnostic.problemSnapshot();
  assert.equal(report, diagnostic.snapshot());
  assert.doesNotMatch(report, /private|https:|getToken/);
  assert.equal(JSON.parse(report).transport, 'libcurl.js/' + pkg.dependencies['libcurl.js']);
  const last = JSON.parse(report).attempts.at(-1);
  assert.deepEqual([last.destination, last.outcome, last.leg, last.httpStatus], ['token-exchange', 'response', 'none', 400]);
  diagnostic.clear();
  assert.equal(diagnostic.problemSnapshot(), '');
});

test('connection check makes one credential-free public request, validates settings, and respects cancellation', async () => {
  const network = { u8: 'https://token.invalid', gs: 'https://game.invalid', hv: 'https://version.invalid' };
  const settings = { content: JSON.stringify({ funcVer: 'V1', configs: { V1: { network } } }) };
  for (const server of SERVER_IDS) {
    const { signal } = new AbortController();
    let count = 0;
    await probeSettings(async (url, request) => {
      count++;
      assert.equal(url, SERVERS[server].networkConfig);
      assert.equal(request.method, 'GET');
      assert.equal(request.body, undefined);
      assert.equal(request.credentials, 'omit');
      assert.equal(request.redirect, 'manual');
      assert.equal(request.signal, signal);
      assert.deepEqual(Object.keys(request.headers).sort(), ['Content-Type', 'User-Agent', 'X-Unity-Version']);
      return { status: 200, json: settings };
    }, server, signal);
    assert.equal(count, 1);
    await assert.rejects(probeSettings(async () => { count++; return { status: 503, json: settings }; }, server, signal));
    await assert.rejects(probeSettings(async () => { count++; return { status: 200, json: null }; }, server, signal));
    await assert.rejects(probeSettings(async () => { count++; return { status: 200, json: settings }; }, server, AbortSignal.abort()));
    assert.equal(count, 3);
  }
});
