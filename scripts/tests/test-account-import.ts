import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { test } from 'node:test';
import { ImportError, isServerId, md5, pullRow, readAccount, readNetwork, readPulls, sendCode, SERVER_IDS, SERVERS, sessionCookie, signIn, u8Sign, yostarHeaders, type ReplaySession, type Transport, type TransportRequest, type TransportResponse } from '../../lib/account-import/yostar';

test('md5 matches Node for empty, block-boundary, long and non-ASCII input', () => {
  for (const text of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(1000), 'doctor@exämple.com 日本']) {
    assert.equal(md5(text), createHash('md5').update(text, 'utf8').digest('hex'), JSON.stringify(text.slice(0, 12)));
  }
});

test('a Yostar request is signed over its head and body, as the client signs it', () => {
  const body = JSON.stringify({ Account: 'doctor@example.com', Randstr: '', Ticket: '' });
  const headers = yostarHeaders(body, 'en', 'device-1', 1_790_000_000_500);
  const { Head, Sign } = JSON.parse(headers.Authorization);
  assert.deepEqual([Head.PID, Head.Lang, Head.DeviceID, Head.Time], ['US-ARKNIGHTS', 'en', 'device-1', 1_790_000_000]);
  assert.equal(Sign, createHash('md5').update(JSON.stringify(Head) + body + '886c085e4a8d30a703367b120dd8353948405ec2').digest('hex').toUpperCase());
});

test('the game token request is signed with HMAC-SHA1 over its fields in key order', async () => {
  const fields = { platform: 1, appId: '1', extension: '{"type":1}', deviceId: 'd' };
  const query = 'appId=1&deviceId=d&extension=%7B%22type%22%3A1%7D&platform=1';
  assert.equal(await u8Sign(fields), createHmac('sha1', '91240f70c09a08a6bc72af1a5c8d4670').update(query).digest('hex'));
});

const NETWORK = { content: JSON.stringify({ funcVer: 'V1', configs: { V1: { network: { u8: 'https://as.example/u8', gs: 'https://gs.example:8443', hv: 'https://static.example/{0}/version' } } } }) };

/** A server that answers each address with a canned reply, and records every request. */
function server(answers: Record<string, unknown>) {
  const calls: { url: string; request: TransportRequest; via: string }[] = [];
  const make = (via: string): Transport => async (url, request) => {
    calls.push({ url, request, via });
    if (!(url in answers)) throw new Error(`unexpected ${url}`);
    return { status: 200, json: answers[url] };
  };
  return { calls, relay: make('relay'), direct: make('direct') };
}

const ANSWERS = {
  'https://en-sdk-api.yostarplat.com/yostar/send-code': { Code: 200, Data: {} },
  'https://en-sdk-api.yostarplat.com/yostar/get-auth': { Code: 200, Data: { Token: 'code-token' } },
  'https://en-sdk-api.yostarplat.com/user/login': { Code: 200, Data: { UserInfo: { ID: 4242, Token: 'yostar-token' } } },
  'https://ak-conf.arknights.global/config/prod/official/network_config': NETWORK,
  'https://as.example/u8/user/v1/getToken': { result: 0, uid: '99', token: 'u8-token' },
  'https://static.example/Android/version': { resVersion: 'res-1', clientVersion: 'client-1' },
  'https://gs.example:8443/account/login': { result: 0, uid: '99', secret: 'session-secret' },
  'https://gs.example:8443/account/syncData': { result: 0, user: { status: { nickName: 'Doctor', nickNumber: '1234' }, troop: { chars: {} } } },
};

test('the import makes the five requests in order, each through the transport it needs', async () => {
  const { calls, relay, direct } = server(ANSWERS);
  const options = { transport: relay, server: 'en' as const, deviceId: 'device-1', now: () => 1_790_000_000_000 };
  // The page reads the server list first, when the reader starts typing.
  const network = await readNetwork(relay, 'en');
  assert.deepEqual(network, { u8: 'https://as.example/u8', gs: 'https://gs.example:8443', hv: 'https://static.example/{0}/version' });
  await sendCode(options, 'doctor@example.com');
  const account = await signIn(options, 'doctor@example.com', '123456');
  // The code's own token comes back too: the Account Center signs in with it (readPulls).
  assert.deepEqual(account, { uid: '4242', token: 'yostar-token', authToken: 'code-token' });
  const steps: string[] = [];
  const user = await readAccount({ transport: relay, direct, deviceId: 'device-1', network, onStep: (step) => steps.push(step) }, account);
  assert.equal(user.status.nickName, 'Doctor');
  assert.deepEqual(steps, ['game-token', 'game-login', 'account']);

  // Only the version file, which allows any origin, goes by the page's own fetch.
  const order = Object.keys(ANSWERS);
  order.unshift(...order.splice(3, 1));
  assert.deepEqual(calls.map((call) => [call.via, call.url]), order.map((url) => [url.includes('static.example') ? 'direct' : 'relay', url]));
  // And it is asked of the server every time: a browser's cached copy outlived a game patch by
  // a day, and the game refuses a login with an old clientVersion.
  assert.equal(calls.find((call) => call.url.includes('static.example'))!.request.cache, 'no-cache');
  const body = (url: string) => JSON.parse(calls.find((call) => call.url === url)!.request.body!);
  const headers = (url: string) => calls.find((call) => call.url === url)!.request.headers;
  assert.deepEqual(body('https://en-sdk-api.yostarplat.com/yostar/get-auth'), { Account: 'doctor@example.com', Code: '123456' });
  assert.equal(body('https://en-sdk-api.yostarplat.com/user/login').Token, 'code-token');

  // The token request carries the Yostar account, one device id, and a valid signature.
  const { sign, ...fields } = body('https://as.example/u8/user/v1/getToken');
  assert.deepEqual(JSON.parse(fields.extension), { type: 1, uid: '4242', token: 'yostar-token' });
  assert.deepEqual([fields.channelId, fields.deviceId], ['3', 'device-1']);
  assert.equal(sign, await u8Sign(fields));

  // The game server: the login with the client's versions, then the data with the session.
  const login = body('https://gs.example:8443/account/login');
  assert.deepEqual([login.token, login.uid, login.assetsVersion, login.clientVersion, login.deviceId], ['u8-token', '99', 'res-1', 'client-1', 'device-1']);
  assert.deepEqual([headers('https://gs.example:8443/account/login').seqnum, headers('https://gs.example:8443/account/login').secret], ['1', '']);
  const sync = headers('https://gs.example:8443/account/syncData');
  assert.deepEqual([sync.secret, sync.uid, sync.seqnum], ['session-secret', '99', '2']);
});

test('optional friend-slot check retains only a count and a failure never breaks the import', async () => {
  for(const result of [['PRIVATE-FRIEND-ID-1','PRIVATE-FRIEND-ID-2'],null]){
    const {calls,relay,direct}=server({...structuredClone(ANSWERS),'https://gs.example:8443/social/getSortListInfo':{result}});
    const user=await readAccount({transport:relay,direct,deviceId:'device',network:await readNetwork(relay,'en'),readFriendSlots:true},{uid:'1',token:'test',authToken:'test'});
    assert.equal(user.status.nickName,'Doctor');
    assert.equal(user.social?.arkpediaFriendCount,result?.length);
    assert.ok(!JSON.stringify(user).includes('PRIVATE-FRIEND-ID'));
    const social=calls.find(call=>call.url.endsWith('/social/getSortListInfo'))!;
    assert.equal(social.request.headers.seqnum,'3');
    assert.deepEqual(JSON.parse(social.request.body!),{type:1,sortKeyList:['level','infoShare'],param:{}});
  }
  const {relay,direct}=server(ANSWERS);
  const user=await readAccount({transport:relay,direct,deviceId:'device',network:await readNetwork(relay,'en'),readFriendSlots:true},{uid:'1',token:'test',authToken:'test'});
  assert.equal(user.status.nickName,'Doctor');assert.equal(user.social?.arkpediaFriendCount,undefined);
});

test('replay continuation starts after the optional social request even if its response is lost', async () => {
  for (const mode of ['disabled', 'success', 'refused', 'lost'] as const) {
    const { calls, relay, direct } = server({ ...structuredClone(ANSWERS),
      ...(mode === 'lost' ? {} : { 'https://gs.example:8443/social/getSortListInfo': { result: mode === 'refused' ? 1 : [] } }),
      'https://gs.example:8443/quest/getBattleReplay': { result: 0, battleReplay: 'fixture' },
    });
    let continuation: ReplaySession | undefined;
    const user = await readAccount({ transport: relay, direct, deviceId: 'device', network: await readNetwork(relay, 'en'),
      readFriendSlots: mode !== 'disabled', onReplaySession: value => { continuation = value; },
    }, { uid: '1', token: 'test', authToken: 'test' });
    assert.equal(user.status.nickName, 'Doctor');
    assert.ok(continuation);
    assert.equal(await continuation.readReplay('main_00-01'), 'fixture');
    assert.equal(await continuation.readReplay('main_00-02'), 'fixture');
    assert.deepEqual(calls.filter(call => call.url.endsWith('/getBattleReplay')).map(call => call.request.headers.seqnum),
      mode === 'disabled' ? ['3', '4'] : ['4', '5'], mode);
    assert.equal(calls.filter(call => call.url.endsWith('/social/getSortListInfo')).length, mode === 'disabled' ? 0 : 1);
  }
});

test('retained welcome mail is read without mutation and replay sequence follows the mailbox requests', async () => {
  const { calls, relay, direct } = server({ ...structuredClone(ANSWERS),
    'https://gs.example:8443/social/getSortListInfo': { result: [] },
    'https://gs.example:8443/mail/getMetaInfoList': { result: [{ mailId: 50001, type: 0, hasItem: 1 }, { mailId: 7, type: 1, hasItem: 1 }] },
    'https://gs.example:8443/mail/listMailBox': { mailList: [{ subject: 'Orundum resupply for newbie Doctors!', hasItem: 1, state: 1, items: [{ id: '4003', count: 3800 }], uid: 'PRIVATE', content: 'PRIVATE' }] },
    'https://gs.example:8443/quest/getBattleReplay': { result: 0, battleReplay: 'fixture' },
  });
  let continuation: ReplaySession | undefined;
  const user = await readAccount({ transport: relay, direct, deviceId: 'd', network: await readNetwork(relay, 'en'), readFriendSlots: true, readWelcomeMail: true, onReplaySession: session => { continuation = session; } }, { uid: '1', token: 't', authToken: 'a' });
  assert.deepEqual(user.arkpediaMailClaims, { known: ['free:welcome-mail'], claimed: ['free:welcome-mail'] });
  assert(!JSON.stringify(user).includes('PRIVATE'));
  const mailbox = calls.filter(call => call.url.includes('/mail/'));
  assert.deepEqual(mailbox.map(call => [call.url.split('/').pop(), call.request.headers.seqnum]), [['getMetaInfoList', '4'], ['listMailBox', '5']]);
  assert.deepEqual(JSON.parse(mailbox[1].request.body!), { mailIdList: [50001], sysMailIdList: [7] });
  assert(continuation); await continuation.readReplay('main_00-01');
  assert.equal(calls.at(-1)!.request.headers.seqnum, '6');
});

test('empty mail stays unknown; failed or malformed optional mail preserves the account without replaying an uncertain session', async () => {
  for (const mode of ['empty', 'lost-meta', 'lost-body', 'refused', 'bad-meta', 'lost-social'] as const) {
    const answers = { ...structuredClone(ANSWERS),
      ...(mode === 'lost-social' ? {} : { 'https://gs.example:8443/social/getSortListInfo': { result: [] } }),
      ...(mode === 'lost-meta' ? {} : { 'https://gs.example:8443/mail/getMetaInfoList': { result: mode === 'empty' ? [] : mode === 'bad-meta' ? 1 : [{ mailId: 9, type: 1, hasItem: 1 }] } }),
      ...(mode === 'lost-body' ? {} : { 'https://gs.example:8443/mail/listMailBox': { result: mode === 'refused' ? 1 : 0, mailList: [] } }),
    };
    const { calls, relay, direct } = server(answers);
    let continuation: ReplaySession | undefined;
    const user = await readAccount({ transport: relay, direct, deviceId: 'd', network: await readNetwork(relay, 'en'), readFriendSlots: true, readWelcomeMail: true, onReplaySession: session => { continuation = session; } }, { uid: '1', token: 't', authToken: 'a' });
    assert.equal(user.status.nickName, 'Doctor');
    assert.equal(!!continuation, mode === 'empty', mode);
    assert.equal(user.arkpediaMailStatus.status, mode === 'empty' ? 'read' : 'unavailable', mode);
    assert.equal(calls.filter(call => call.url.endsWith('/getMetaInfoList')).length, mode === 'lost-social' ? 0 : 1);
    assert.equal(calls.filter(call => call.url.endsWith('/listMailBox')).length, ['lost-body', 'refused'].includes(mode) ? 1 : 0);
    assert.equal(user.arkpediaMailClaims?.known.length ?? 0, 0);
  }
});

test('a refusal names the step that failed and what the server said', async () => {
  const options = (answers: Record<string, unknown>) => ({ transport: server(answers).relay, server: 'en' as const, deviceId: 'd' });
  const refusal = async (promise: Promise<unknown>, step: string, message: RegExp) => {
    const error = await promise.then(() => null, (caught) => caught);
    assert.ok(error instanceof ImportError, String(error));
    assert.equal(error.step, step);
    assert.match(error.message, message);
  };
  for (const Msg of ['Too many requests', '邮件发送频率上限,错误代码:1']) {
    await refusal(sendCode(options({ ...ANSWERS, 'https://en-sdk-api.yostarplat.com/yostar/send-code': { Code: 100403, Msg } }), 'a@b.c'),
      'send-code', /Yostar is limiting email-code requests.*already received/);
  }
  let requests = 0;
  await refusal(sendCode({ transport: async () => { requests++; return { status: 429, json: null }; }, server: 'en', deviceId: 'd' }, 'a@b.c'),
    'send-code', /Yostar is limiting email-code requests/);
  assert.equal(requests, 1);
  await refusal(signIn(options({ ...ANSWERS, 'https://en-sdk-api.yostarplat.com/yostar/get-auth': { Code: 100110, Msg: 'Wrong code' } }), 'a@b.c', '1'),
    'sign-in', /Wrong code/);
  const { relay, direct } = server({ ...ANSWERS, 'https://as.example/u8/user/v1/getToken': { result: 4 } });
  await refusal(readAccount({ transport: relay, direct, deviceId: 'd', network: await readNetwork(relay, 'en') }, { uid: '1', token: 't', authToken: 'a' }), 'game-token', /result 4/);
  await refusal(readNetwork(server({ 'https://ak-conf.arknights.global/config/prod/official/network_config': { content: '{}' } }).relay, 'en'), 'network', /server list could not be read/);
  // A transport that cannot connect (the relay refusing a host, the network down).
  const down: Transport = async () => { throw new Error('Request failed with error code 35: SSL connect error'); };
  await refusal(sendCode({ transport: down, server: 'en', deviceId: 'd' }, 'a@b.c'), 'send-code', /could not reach en-sdk-api\.yostarplat\.com: .*SSL connect error/);
});

test('the server list recovers from temporary curl connection refusals on every server', async () => {
  for (const id of SERVER_IDS) {
    const calls: string[] = [];
    const transport: Transport = async (url, request) => {
      calls.push(url);
      assert.equal(request.method, 'GET');
      if (calls.length < 3) throw new Error('Request failed with error code 7: Could not connect to server');
      return { status: 200, json: NETWORK };
    };
    assert.equal((await readNetwork(transport, id)).gs, 'https://gs.example:8443');
    assert.deepEqual(calls, Array(3).fill(SERVERS[id].networkConfig));
  }
});

test('email codes retry a failed connection once on the same server/device with a fresh signature', async () => {
  for (const id of SERVER_IDS) {
    const calls: { url: string; request: TransportRequest }[] = [];
    let retries = 0;
    let time = 1_790_000_000_000;
    await sendCode({ server: id, deviceId: 'same-device', now: () => time, transport: async (url, request) => {
      calls.push({ url, request });
      if (calls.length === 1) throw new Error('Request failed with error code 7: Could not connect to server');
      return { status: 200, json: { Code: 200, Data: {} } };
    } }, 'a@b.c', () => { retries++; time += 1000; });
    assert.equal(retries, 1);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.url === `${SERVERS[id].yostar}/yostar/send-code`));
    assert.ok(calls.every(call => call.request.redirect === 'manual'), 'no hidden redirect can deliver before a later connect failure');
    assert.equal(calls[0].request.body, calls[1].request.body);
    const heads = calls.map(call => JSON.parse(call.request.headers.Authorization).Head);
    assert.ok(heads.every(head => head.DeviceID === 'same-device' && head.PID === SERVERS[id].pid));
    assert.equal(heads[1].Time - heads[0].Time, 1);
  }
});

test('email-code DNS/connect retries are bounded and explain when to try again', async () => {
  for (const code of [6, 7]) {
    let calls = 0;
    await assert.rejects(sendCode({ server: 'en', deviceId: 'd', transport: async () => {
      calls++;
      throw new Error(`Request failed with error code ${code}: unavailable`);
    } }, 'a@b.c'), error => error instanceof ImportError && error.step === 'send-code'
      && error.connectionCode === code && /wait 1 minute/.test(error.message));
    assert.equal(calls, 2);
  }
});

test('possible code delivery, TLS failures and provider refusals never automatically resend', async () => {
  for (const code of [28, 35, 52, 55, 56, 60]) {
    let calls = 0;
    await assert.rejects(sendCode({ server: 'en', deviceId: 'd', transport: async () => {
      calls++;
      throw new Error(`Request failed with error code ${code}: transport failure`);
    } }, 'a@b.c'), /Check your email.*at least 1 minute/);
    assert.equal(calls, 1);
  }
  for (const status of [302, 307, 403, 429, 500, 502, 504]) {
    let calls = 0;
    await assert.rejects(sendCode({ server: 'en', deviceId: 'd', transport: async () => {
      calls++;
      return { status, json: null };
    } }, 'a@b.c'), ImportError);
    assert.equal(calls, 1);
  }
  let calls = 0;
  await assert.rejects(sendCode({ server: 'en', deviceId: 'd', transport: async () => {
    calls++;
    return { status: 200, json: { Code: 1, Msg: '邮件发送频率上限' } };
  } }, 'a@b.c'), /at least 1 minute.*may need longer/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(signIn({ server: 'en', deviceId: 'd', transport: async () => {
    calls++;
    throw new Error('Request failed with error code 7: Could not connect to server');
  } }, 'a@b.c', '123456'), ImportError);
  assert.equal(calls, 1, 'code verification is never automatically replayed');
});

test('server-list retries stop after three connection failures and allow a fresh attempt', async () => {
  let calls = 0;
  const transport: Transport = async () => {
    if (++calls <= 3) throw new Error('Request failed with error code 7: Could not connect to server');
    return { status: 200, json: NETWORK };
  };
  await assert.rejects(readNetwork(transport, 'en'), (error: unknown) => error instanceof ImportError && error.step === 'network' && /error code 7/.test(error.message));
  assert.equal(calls, 3);
  assert.equal((await readNetwork(transport, 'en')).gs, 'https://gs.example:8443');
});

test('server-list gateway errors retry, but HTTP refusals, TLS errors and malformed data do not', async () => {
  let gatewayCalls = 0;
  await readNetwork(async () => ({ status: ++gatewayCalls < 3 ? 503 : 200, json: NETWORK }), 'en');
  assert.equal(gatewayCalls, 3);
  for (const answer of [{ status: 403, json: NETWORK }, { status: 200, json: { content: '{}' } }]) {
    let calls = 0;
    await assert.rejects(readNetwork(async () => { calls++; return answer; }, 'en'), ImportError);
    assert.equal(calls, 1);
  }
  let tlsCalls = 0;
  await assert.rejects(readNetwork(async () => { tlsCalls++; throw new Error('Request failed with error code 60: certificate verification failed'); }, 'en'), /certificate verification failed/);
  assert.equal(tlsCalls, 1);
});

test('saved sign-in credentials are excluded from backup files', async () => {
  const { formatBackup } = await import('../../lib/account/backup');
  const { SAVED_LOGIN_KEY } = await import('../../lib/account-import/savedLogin');
  const store = new Map([[SAVED_LOGIN_KEY, JSON.stringify({ server: 'en', email: 'doctor@example.com', uid: '42', token: 'secret-token', authToken: 'secret-auth', deviceId: 'd' })]]);
  const backup = formatBackup({ getItem: (key: string) => store.get(key) ?? null } as never);
  assert.doesNotMatch(backup, /secret-token|secret-auth|doctor@example\.com/);
});

test('a remembered sign-in is read back only when whole, and its email is shown masked', async () => {
  const { maskEmail, parseSavedLogin } = await import('../../lib/account-import/savedLogin');
  const login = { server: 'en', email: 'doctor@example.com', uid: '42', token: 't', authToken: 'a', deviceId: 'd' };
  assert.deepEqual(parseSavedLogin(JSON.stringify(login)), login);
  assert.equal(parseSavedLogin(JSON.stringify({ ...login, authToken: '' })), null, 'without the code token, no pull history');
  assert.equal(parseSavedLogin(JSON.stringify({ ...login, server: 'toString' })), null);
  assert.equal(parseSavedLogin('{not json'), null);
  assert.equal(maskEmail('doctor@example.com'), 'd•••@example.com');
});

test('the relay address is config/relay.json\'s, a wss:// Wisp endpoint', async () => {
  const { RELAY_URL } = await import('../../lib/account-import/relay');
  const config = (await import('../../config/relay.json')).default;
  assert.equal(RELAY_URL, config.url);
  assert.equal(RELAY_URL, 'wss://preview-relay.arkpedia.net/wisp/');
  // libcurl.js needs the trailing slash, and only an encrypted WebSocket is acceptable.
  assert.match(RELAY_URL, /^wss:\/\/[a-z0-9.-]+\/wisp\/$/);
});

test('the relay uses a bounded session instead of retaining more connections than Wisp permits', async () => {
  const { createRelaySession } = await import('../../lib/account-import/relay');
  const limits: number[][] = [];
  class Session {
    set_connections(...values: number[]) { limits.push(values); }
    close() {}
    async fetch(_url: string, _request: unknown) { return new Response('{}'); }
  }
  const session = createRelaySession({ HTTPSession: Session });
  assert.ok(session instanceof Session);
  assert.deepEqual(limits, [[6, 4, 2]], 'at most six active and four idle connections, below the eight-stream relay budget');
  assert.equal((await session.fetch('https://as.example/', { method: 'GET', headers: {} })).status, 200);
});

/* The Account Center: a sign-in that sets the session in two cookies, then the pull history a
   page at a time. `pages` is how many full pages of 50 there are before the last short one. */
function accountCenter({ pages = 1, cookies = ['YSSID=session-id; Path=/; HttpOnly', 'YSSID.sig=session-sig; Path=/; HttpOnly'], login = 200, center = 'https://account.yo-star.com' } = {}) {
  const calls: { url: string; request: TransportRequest }[] = [];
  const row = (n: number) => ({ charId: `char_${n}_test`, charName: `Test ${n}`, star: n > 0 && n % 7 === 0 ? '6' : '3', poolId: 'LIMITED_EN_41_0_1', poolName: 'A Limited Banner', typeName: 'Limited', at: String((1_790_000_000 - Math.floor(n / 10)) * 1000) });
  const transport: Transport = async (url, request): Promise<TransportResponse> => {
    calls.push({ url, request });
    if (url === `${center}/api/user/login`) return { status: login, json: { code: 0 }, headers: [['content-type', 'application/json'], ...cookies.map((value) => ['Set-Cookie', value] as [string, string])] };
    const index = Number(new URL(url).searchParams.get('index'));
    const count = index <= pages ? 50 : 7;
    return { status: 200, json: { code: 0, data: { rows: Array.from({ length: count }, (_, i) => row((index - 1) * 50 + i)), count: pages * 50 + 7 } } };
  };
  return { calls, transport };
}

test('the pull history: the Account Center signed in with the code token, then every page read with its session', async () => {
  const site = accountCenter({ pages: 2 });
  const rows = await readPulls(site.transport, 'en', 'doctor@example.com', { uid: '4242', token: 'yostar-token', authToken: 'code-token' });
  assert.equal(rows.length, 107);
  // The Account Center's milliseconds, read as seconds (the first build put pulls in the year 58679).
  assert.deepEqual(rows[0], { at: 1_790_000_000, poolId: 'LIMITED_EN_41_0_1', poolName: 'A Limited Banner', charId: 'char_0_test', charName: 'Test 0', star: 3 });
  assert.equal(rows[7].star, 6, 'the star arrives as a string and is read as a number');
  const [login, ...pages] = site.calls;
  assert.equal(login.request.method, 'POST');
  assert.deepEqual(JSON.parse(login.request.body!), { channel: 'yostar', token: 'code-token', openId: 'doctor@example.com', account: 'doctor@example.com', checkAccount: false });
  assert.equal(login.request.headers.Origin, 'https://account.yo-star.com');
  // Three pages (50, 50, then 7), each with the session the sign-in set, and nothing after the short one.
  assert.deepEqual(pages.map((call) => call.url), [1, 2, 3].map((index) => `https://account.yo-star.com/api/game/gachas?key=ark&index=${index}&size=50`));
  assert.ok(pages.every((call) => call.request.method === 'GET' && call.request.headers.Cookie === 'YSSID=session-id; YSSID.sig=session-sig'));
});

test('Japan and Korea sign in as Global does: their own product and language, hosts and Account Center', async () => {
  assert.deepEqual(SERVER_IDS, ['en', 'jp', 'kr']);
  assert.deepEqual([isServerId('jp'), isServerId('kr'), isServerId('cn'), isServerId('toString'), isServerId(undefined)], [true, true, false, false, false]);
  // The head names the server's game and language; the signature is the one every server takes.
  for (const [server, pid, lang] of [['jp', 'JP-AK', 'jp'], ['kr', 'KR-ARKNIGHTS', 'ko']] as const) {
    const body = '{"Account":"a@b.c"}';
    const { Head, Sign } = JSON.parse(yostarHeaders(body, server, 'device-1', 1_790_000_000_500).Authorization);
    assert.deepEqual([Head.PID, Head.Lang], [pid, lang]);
    assert.equal(Sign, createHash('md5').update(JSON.stringify(Head) + body + '886c085e4a8d30a703367b120dd8353948405ec2').digest('hex').toUpperCase());
  }
  // Each server's code is asked of its own host: KR's is JP's, which has no host of its own.
  const asked: string[] = [];
  const yostar: Transport = async (url) => { asked.push(url); return { status: 200, json: { Code: 200, Data: {} } }; };
  for (const server of SERVER_IDS) await sendCode({ transport: yostar, server, deviceId: 'device-1' }, 'a@b.c');
  assert.deepEqual(asked, ['https://en-sdk-api.yostarplat.com/yostar/send-code', 'https://jp-sdk-api.yostarplat.com/yostar/send-code', 'https://jp-sdk-api.yostarplat.com/yostar/send-code']);
  // The game's server list is the server's own: KR's game server answers on 443.
  const config = (network: Record<string, string>) => JSON.stringify({ funcVer: 'V1', configs: { V1: { network } } });
  const lists: Record<string, Record<string, string>> = {
    'https://ak-conf.arknights.jp/config/prod/official/network_config': { gs: 'https://gs.arknights.jp:8443', u8: 'https://as.arknights.jp/u8', hv: 'https://ark-jp-static-online.yo-star.com/assetbundle/official/{0}/version' },
    'https://ak-conf.arknights.kr/config/prod/official/network_config': { gs: 'https://gs.arknights.kr:443', u8: 'https://as.arknights.kr:443/u8', hv: 'https://ark-kr-static-online-1300509597.yo-star.com/assetbundle/official/{0}/version' },
  };
  const conf: Transport = async (url) => ({ status: 200, json: { content: config(lists[url]) } });
  assert.equal((await readNetwork(conf, 'jp')).gs, 'https://gs.arknights.jp:8443');
  assert.equal((await readNetwork(conf, 'kr')).gs, 'https://gs.arknights.kr:443');
  // The pull history is the server's own Account Center's.
  for (const [server, center] of [['jp', 'https://account.yostar.co.jp'], ['kr', 'https://account.yostar.kr']] as const) {
    const site = accountCenter({ center });
    assert.equal((await readPulls(site.transport, server, 'a@b.c', { uid: '1', token: 't', authToken: 'a' })).length, 57);
    assert.deepEqual(site.calls.map((call) => new URL(call.url).origin), [center, center, center]);
    assert.equal(site.calls[0].request.headers.Origin, center);
  }
  // Every host the import names is one the relay is told to allow (config/relay.json's list,
  // which the relay repository's config must match).
  const allowed = (JSON.parse((await import('node:fs')).readFileSync('config/relay.json', 'utf8')).allowedHosts as string[]).map((pattern) => new RegExp(pattern));
  for (const server of SERVER_IDS) {
    for (const address of [SERVERS[server].yostar, SERVERS[server].networkConfig, SERVERS[server].accountCenter]) {
      const host = new URL(address).hostname;
      assert.ok(allowed.some((pattern) => pattern.test(host)), `${host} (${server}) is on the relay's list`);
    }
  }
});

test('a pull history the Account Center will not give is an ImportError of its own step, and a malformed row is left out', async () => {
  const refusal = async (promise: Promise<unknown>, message: RegExp) => {
    const error = await promise.then(() => null, (thrown) => thrown);
    assert.ok(error instanceof ImportError && error.step === 'pulls' && message.test(error.message), String(error));
  };
  const account = { uid: '1', token: 't', authToken: 'a' };
  await refusal(readPulls(accountCenter({ cookies: ['YSSID=only-half; Path=/'] }).transport, 'en', 'a@b.c', account), /did not sign in/);
  await refusal(readPulls(accountCenter({ login: 403 }).transport, 'en', 'a@b.c', account), /HTTP 403/);
  await refusal(readPulls(async () => { throw new Error('the relay refused the host'); }, 'en', 'a@b.c', account), /could not reach the Account Center: the relay refused the host/);
  // Cookies: two Set-Cookie lines, any case, attributes dropped; a name merely starting with YSSID is not it.
  assert.equal(sessionCookie([['set-cookie', 'YSSID.sig=s; Path=/'], ['SET-COOKIE', 'YSSID=i; Secure'], ['Set-Cookie', 'YSSIDX=no']]), 'YSSID=i; YSSID.sig=s');
  assert.equal(sessionCookie(undefined), null);
  assert.equal(pullRow({ charId: 'char_1_a', poolId: 'P', at: 0 }), null, 'no time');
  assert.equal(pullRow({ charId: '../x', poolId: 'P', at: 5 }), null, 'not an id');
  assert.deepEqual(pullRow({ charId: 'char_1_a', poolId: 'P', at: 5, star: 9 }), { at: 5, poolId: 'P', poolName: null, charId: 'char_1_a', charName: null, star: null });
});

test('the sign-in reads the pull history after the account, and a history it cannot read stops nothing', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('components/account-import/GameSignIn.tsx', 'utf8');
  const read = source.slice(source.indexOf('async function read('), source.indexOf('async function onImport'));
  assert.ok(read.indexOf('readAccount(') < read.indexOf('readPulls('), 'the account first');
  assert.match(read, /try \{\s*pulls = \{ rows: await readPulls\(/);
  assert.match(read, /catch \(error\) \{\s*pulls = \{ rows: null, error: describe\(error\) \};/);
});

test('event shop import reads catalogue items against sync purchases and advances replay sequence', async () => {
  const { calls, relay, direct } = server({ ...structuredClone(ANSWERS),
    'https://gs.example:8443/account/syncData': { result: 0, user: { status: { nickName: 'Doctor' }, tshop: { shop_act42sre: { info: [{ id: 'act42sre_2', count: 3 }] } } } },
    'https://gs.example:8443/templateShop/getGoodList': { data: { shopId: 'shop_act42sre', shopGroup: { main: { shopGood: { act42sre_2: { goodId: 'act42sre_2', goodType: 'NORMAL', item: { id: '7003', count: 1 }, availCount: 3 } } } } } },
    'https://gs.example:8443/quest/getBattleReplay': { battleReplay: 'fixture' },
  });
  let continuation: import('../../lib/account-import/yostar').ReplaySession | undefined;
  const user = await readAccount({ transport: relay, direct, deviceId: 'test', network: await readNetwork(relay, 'en'),
    eventShops: async () => [{ shopId: 'shop_act42sre', eventId: 'act42sre' }, { shopId: 'shop_act50side', eventId: 'act50side' }], onReplaySession: session => { continuation = session; } }, { uid: '1', token: 'test', authToken: 'test' });
  assert.deepEqual(user.arkpediaEventPermits, { act42sre: 3 });
  const read = calls.find(call => call.url.endsWith('/templateShop/getGoodList'))!;
  assert.deepEqual(JSON.parse(read.request.body!), { shopId: 'shop_act42sre' });
  assert.equal(read.request.headers.seqnum, '3');
  assert.equal(calls.filter(call => call.url.includes('templateShop/')).length, 1);
  await continuation!.readReplay('main_00-02');
  assert.equal(calls.at(-1)!.request.headers.seqnum, '4');
  assert.ok(!calls.some(call => /buyGood|receive/.test(call.url)));
});

test('unavailable shop read keeps the wallet, stops optional requests and withholds replay continuation', async () => {
  const { calls, relay, direct } = server({ ...structuredClone(ANSWERS),
    'https://gs.example:8443/account/syncData': { result: 0, user: { status: { diamondShard: 12345 }, tshop: { shop_act42sre: { info: [] }, shop_act50side: { info: [] } } } },
  });
  let continuation = false;
  const user = await readAccount({ transport: relay, direct, deviceId: 'test', network: await readNetwork(relay, 'en'), eventShops: async () => [{ shopId: 'shop_act42sre', eventId: 'act42sre' }, { shopId: 'shop_act50side', eventId: 'act50side' }], onReplaySession: () => { continuation = true; } }, { uid: '1', token: 'test', authToken: 'test' });
  assert.equal(user.status.diamondShard, 12345);
  assert.equal(user.arkpediaEventPermits, undefined);
  assert.equal(continuation, false);
  assert.equal(calls.filter(call => call.url.includes('templateShop/')).length, 1);
});

test('Global cash progress reads current tier IDs only when needed and protects the replay sequence', async () => {
  const cashList = 'https://gs.example:8443/shop/getCashGoodList';
  const reset = Date.parse('2026-01-16T15:00:00Z');
  const tier = { id: 'one', name: '1 Originite Prime', permits: 0, tenRolls: 0, orundum: 0, originitePrime: 1,
    start: 1, end: 9e14, expires: 9e14, limit: 999, topup: { first: 2, repeat: 0, reset } };
  const lookup = { goodList: [{ goodId: 'current-sale-1', diamondNum: 1, doubleCount: 3, plusNum: 0 }] };
  for (const mode of ['unavailable', 'empty', 'malformed', 'disabled', 'success', 'lost', 'no-public-tier', 'invalid-list']) {
    const info = mode === 'empty' ? [] : mode === 'unavailable' ? undefined : [{ id: 'current-sale-1', count: mode === 'malformed' ? '1' : 1 }];
    const { calls, relay, direct } = server({ ...structuredClone(ANSWERS),
      'https://gs.example:8443/account/syncData': { result: 0, user: { status: { nickName: 'Demo' }, shop: { CASH: { info } } } },
      'https://gs.example:8443/quest/getBattleReplay': { result: 0, battleReplay: 'fixture' },
      ...(mode === 'lost' ? {} : { [cashList]: mode === 'invalid-list' ? { goodList: null } : lookup }),
    });
    let continuation: ReplaySession | undefined;
    const user = await readAccount({ transport: relay, direct, deviceId: 'd', network: await readNetwork(relay, 'en'),
      primeOffers: mode === 'disabled' ? undefined : async () => mode === 'no-public-tier' ? null : [tier],
      onReplaySession: session => { continuation = session; } }, { uid: '1', token: 't', authToken: 'a' });
    assert.equal(user.status.nickName, 'Demo');
    const read = calls.filter(call => call.url.includes('/shop/'));
    assert.equal(read.length, ['success', 'lost', 'invalid-list'].includes(mode) ? 1 : 0);
    if (read.length) {
      assert.equal(read[0].url, cashList);
      assert.equal(read[0].request.headers.seqnum, '3');
      assert.deepEqual(JSON.parse(read[0].request.body!), {});
    }
    const key = 'op-1@' + reset;
    assert.deepEqual(user.arkpediaPrimePurchases, mode === 'success' ? { [key]: 1 } : mode === 'empty' ? { [key]: 0 } : undefined);
    if (mode === 'lost' || mode === 'invalid-list') assert.equal(continuation, undefined);
    else {
      assert(continuation);
      await continuation.readReplay('main_00-01');
      assert.equal(calls.at(-1)!.request.headers.seqnum, mode === 'success' ? '4' : '3');
    }
  }
});
