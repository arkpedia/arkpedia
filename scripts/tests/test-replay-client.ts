import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { requestReplayPermit } from '../../lib/replays/permit';
import { replayCloud } from '../../lib/replays/cloud';
import { createReplayImport } from '../../lib/replays/import';
import { REPLAY_LOCK, replayRetrySeconds, waitForReplay } from '../../lib/replays/queue';
import { ReplayRequestError } from '../../lib/account-import/yostar';

function browserStorage() {
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const entries=new Map<string,string>();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>entries.get(key)??null,setItem:(key:string,value:string)=>entries.set(key,value)}});
  return ()=>{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else Reflect.deleteProperty(globalThis,'localStorage');};
}

test('a game import scopes auto-deploys to its account and never reads a contested or paused session', async t => {
  const imported = createReplayImport({ uid: '42', readReplay: async () => assert.fail('unexpected game request') }, [
    { stageId: 'main_00-01', fingerprint: 'a', hasReplay: true },
    { stageId: 'main_00-02', fingerprint: 'b', hasReplay: false },
  ], 'jp');
  assert.deepEqual(imported.info, { namespace: 'jp:42', server: 'jp', available: 1 });
  assert.equal(imported.hasStage('main_00-01'), true);
  assert.equal(imported.hasStage('main_00-02'), false);
  assert.equal(imported.needsLogin(new ReplayRequestError('expired')), true);
  assert.equal(imported.needsLogin(new Error('paused')), false);

  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else Reflect.deleteProperty(globalThis, 'navigator');
  });
  let busy = true;
  const request = async (name: string, options: LockOptions, callback: LockGrantedCallback<unknown>) => {
    assert.equal(name, REPLAY_LOCK);
    assert.deepEqual(options, { ifAvailable: true });
    return callback(busy ? null : { name, mode: 'exclusive' });
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request } } });
  const controller = new AbortController();
  const start = () => imported.run({
    signal: controller.signal, owner: null, progress: () => {}, waiting: () => {}, check: () => {},
  });
  await assert.rejects(start(), /Another tab/);
  busy = false;
  controller.abort();
  await assert.rejects(start(), { name: 'AbortError' });
});

test('waiting clients keep their place, follow short server delays and cancel without contacting the game',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:0});
  const restore=browserStorage();t.after(restore);
  const requests:string[]=[],positions:number[]=[];
  t.mock.method(globalThis,'fetch',async(_url:RequestInfo|URL,init:RequestInit={})=>{
    requests.push(init.method!);assert.equal(init.credentials,'omit');assert.deepEqual(Object.keys(JSON.parse(init.body as string)),['client']);
    return Response.json(init.method==='DELETE'?{cancelled:true}:{granted:false,retryAfterMs:500,position:3});
  });
  const abort=new AbortController();
  const pending=requestReplayPermit(abort.signal,position=>positions.push(position!));
  const stopped=assert.rejects(pending,{name:'AbortError'});
  await setImmediate();
  for(let i=0;i<5;i++){t.mock.timers.tick(600);await setImmediate();}
  assert.equal(requests.filter(method=>method==='POST').length,6,'no exponential backoff after repeated waits');
  assert.deepEqual(positions,Array(6).fill(3));
  abort.abort();await stopped;await setImmediate();
  assert.equal(requests.at(-1),'DELETE');
  const count=requests.length;t.mock.timers.tick(60000);await setImmediate();assert.equal(requests.length,count);
});

test('admission failures and delayed grants fail closed, while legacy grant responses still work',async t=>{
  const restore=browserStorage();t.after(restore);
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({granted:true}));
  await requestReplayPermit(new AbortController().signal);
  fetch.mock.mockImplementation(async()=>Response.json({error:'unavailable'},{status:503}));
  await assert.rejects(requestReplayPermit(new AbortController().signal),/temporarily unavailable/);
  t.mock.timers.enable({apis:['setTimeout','Date'],now:0});
  let time=0,posts=0;t.mock.method(performance,'now',()=>time);
  const abort=new AbortController();
  fetch.mock.mockImplementation(async(_url:RequestInfo|URL,init:RequestInit={})=>{
    if(init.method==='POST'){posts++;time+=1500;}
    return Response.json({granted:true});
  });
  let waiting=false;
  const pending=requestReplayPermit(abort.signal,()=>{waiting=true;});
  const stopped=assert.rejects(pending,{name:'AbortError'});
  await setImmediate();assert.equal(waiting,true);assert.equal(posts,1);
  abort.abort();await stopped;
});

test('replay waits clean up on completion and report the same pause before or during a wait', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const { signal } = controller;
  const completed = waitForReplay(100, signal);
  t.mock.timers.tick(100);
  await completed;
  assert.equal(getEventListeners(signal, 'abort').length, 0);

  const paused = { name: 'AbortError', message: 'Paused' };
  const inFlight = waitForReplay(100, signal);
  controller.abort('session changed');
  await assert.rejects(inFlight, paused);
  await assert.rejects(waitForReplay(100, signal), paused);
  assert.equal(getEventListeners(signal, 'abort').length, 0);
});

test('the sync queue honors the cloud retry interval', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 429, headers: { 'Retry-After': '120' } }));
  await assert.rejects(replayCloud('owner', 'en:1').manifest(), error => replayRetrySeconds(error) === 120);
});

test('cloud reads have their own short pacing and pause cancels a pending restore',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:0});
  let calls=0;
  t.mock.method(globalThis,'fetch',async(_url:RequestInfo|URL,init:RequestInit={})=>{
    calls++;assert.equal(init.credentials,'same-origin');assert.ok(init.signal);
    return Response.json({records:[],record:{stageId:'main_00-01'}});
  });
  const abort=new AbortController(),cloud=replayCloud('owner','en:1',abort.signal);
  await cloud.manifest();assert.equal(calls,1);
  const first=cloud.read('main_00-01');await setImmediate();assert.equal(calls,1);
  t.mock.timers.tick(700);await first;assert.equal(calls,2);
  const next=cloud.read('main_00-02');const stopped=assert.rejects(next,{name:'AbortError'});
  abort.abort();await stopped;t.mock.timers.tick(10000);assert.equal(calls,2);
});
