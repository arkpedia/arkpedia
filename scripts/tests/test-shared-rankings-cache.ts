import test from 'node:test';
import assert from 'node:assert/strict';
import {sharedRankingResult,sharedRosterResult,RankingBusy,RANKING_SNAPSHOT_DAY,type RankingBucket} from '../../lib/community/sharedRankingsCache';
import type {CommunityRankings} from '../../lib/community/rankings';

function bucket(){
  let version=0;const objects=new Map<string,{etag:string;body:string}>();
  const store:RankingBucket={
    async get(key){const row=objects.get(key);return row?{etag:row.etag,text:async()=>row.body}:null;},
    async put(key,body,options){const old=objects.get(key),condition=options?.onlyIf;
      if(condition?.etagMatches&&old?.etag!==condition.etagMatches||condition?.etagDoesNotMatch==='*'&&old)return null;
      const row={etag:String(++version),body};objects.set(key,row);return {etag:row.etag};},
  };return {store,objects};
}
const result=(contributors=10):CommunityRankings=>({contributors,roster:contributors>=10?[]:null,replayContributors:0,replays:0,battles:null});
test('independent readers and isolates share one aggregate refresh through a conditional bucket lease',async()=>{
  const {store}=bucket();let reads=0,release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
  const load=async()=>{reads++;await gate;return result();};
  const first=sharedRankingResult(store,'all','consent-1',load);
  await new Promise(resolve=>setTimeout(resolve,5));
  const others=Array.from({length:4},()=>sharedRankingResult(store,'all','consent-1',load));
  release();assert.deepEqual(await Promise.all([first,...others]),Array(5).fill(result()));assert.equal(reads,1);
  assert.deepEqual(await sharedRankingResult(store,'all','consent-1',load),result());assert.equal(reads,1);
});
test('withdrawn consent never uses a warm or stale aggregate, and failed refreshes remain retryable',async()=>{
  const {store}=bucket();let time=1_000;const options={now:()=>time,wait:async(ms:number)=>{time+=ms;}};
  await sharedRankingResult(store,'all','before',async()=>result(),options);
  await assert.rejects(sharedRankingResult(store,'all','withdrawn',async()=>{throw Error('database overloaded');},options),/overloaded/);
  assert.deepEqual(await sharedRankingResult(store,'all','withdrawn',async()=>result(9),options),result(9));
  time+=RANKING_SNAPSHOT_DAY+1;assert.deepEqual(await sharedRankingResult(store,'all','withdrawn',async()=>result(8),options),result(8));
});

test('roster views upgrade a fresh legacy snapshot once and preserve its replay expiration',async()=>{
  const {store}=bucket();let time=1000,upgrades=0,full=0;
  const dated={...result(),replays:27};
  const load=async()=>{full++;return dated;};
  const options={now:()=>time,upgradeRoster:async(previous:CommunityRankings)=>{
    upgrades++;return {...previous,rosterProgressReady:true as const};
  }};
  await sharedRankingResult(store,'all','same',load,{now:()=>time});
  time+=RANKING_SNAPSHOT_DAY-60_000;
  const concurrent=await Promise.all(Array.from({length:3},()=>sharedRankingResult(store,'all','same',load,options)));
  assert.ok(concurrent.every(row=>row.rosterProgressReady&&row.replays===27));
  assert.equal(upgrades,1);
  assert.equal(full,1);
  time+=60_001;
  await sharedRankingResult(store,'all','same',load,{now:()=>time});
  assert.equal(full,2);
});

test('roster views can upgrade a stale legacy snapshot when the daily refresh was missed',async()=>{
  const {store}=bucket();let time=1000;
  await sharedRankingResult(store,'all','same',async()=>({...result(),replays:27}),{now:()=>time});
  time+=RANKING_SNAPSHOT_DAY*1.5;
  const upgraded=await sharedRankingResult(store,'all','same',async()=>{
    assert.fail('a roster upgrade should leave the stale replay aggregates for the daily refresh');
  },{now:()=>time,upgradeRoster:async previous=>({...previous,rosterProgressReady:true})});
  assert.equal(upgraded.rosterProgressReady,true);
  assert.equal(upgraded.replays,27);
  const refreshed=await sharedRankingResult(store,'all','same',async()=>result(15),{now:()=>time});
  assert.equal(refreshed.contributors,15);
});

test('a failed roster-only upgrade backs off and a known consent change returns no old snapshot',async()=>{
  const {store}=bucket();let time=1000,attempts=0;
  const load=async()=>result();
  await sharedRankingResult(store,'all','same',load,{now:()=>time});
  const options={now:()=>time,upgradeRoster:async()=>{attempts++;throw Error('database unavailable');}};
  const logError=console.error;console.error=()=>{};
  try{
    assert.deepEqual(await sharedRankingResult(store,'all','same',load,options),result());
    assert.deepEqual(await sharedRankingResult(store,'all','same',load,options),result());
    assert.equal(attempts,1);
    time+=300_001;
    await assert.rejects(sharedRankingResult(store,'all','same',load,{...options,upgradeRoster:async()=>{
      throw Object.assign(new Error('consent changed'),{code:'COMMUNITY_CONSENT_CHANGED'});
    }}),/consent changed/);
  }finally{console.error=logError;}
});
test('overload fallback is recent, consent-matched and bounded rather than extended indefinitely',async()=>{
  const {store}=bucket();let time=1_000;const options={now:()=>time,wait:async(ms:number)=>{time+=ms;}};
  await sharedRankingResult(store,'all','same',async()=>result(),options);time+=RANKING_SNAPSHOT_DAY+1;
  const overloaded=async():Promise<CommunityRankings>=>{throw Error('D1 DB is overloaded');};
  const error=console.error;console.error=()=>{};
  try{assert.deepEqual(await sharedRankingResult(store,'all','same',overloaded,options),result());time+=RANKING_SNAPSHOT_DAY+1;
    await assert.rejects(sharedRankingResult(store,'all','same',overloaded,options),/overloaded/);
  }finally{console.error=error;}
});
test('different filters stay separate and an abandoned lease can be recovered',async()=>{
  const {store}=bucket(),options={now:()=>20_000};
  await store.put('community-rankings/v2/all',JSON.stringify({lease:{expires:10_000,nonce:'abandoned'}}));
  assert.deepEqual(await sharedRankingResult(store,'all','same',async()=>result(12),options),result(12));
  assert.deepEqual(await sharedRankingResult(store,'jp','same',async()=>result(3),options),result(3));
});
test('an expired refresh owner cannot overwrite a newer aggregate or release its lease',async()=>{
  const {store}=bucket();let time=1_000,release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve),options={now:()=>time};
  const old=sharedRankingResult(store,'all','same',async()=>{await gate;return result(10);},options);
  await new Promise(resolve=>setTimeout(resolve,5));time+=120_001;
  assert.deepEqual(await sharedRankingResult(store,'all','same',async()=>result(11),options),result(11));
  release();await old;
  assert.deepEqual(await sharedRankingResult(store,'all','same',async()=>{throw Error('must use newer result');},options),result(11));
});
test('daily snapshots remain warm across visitors for a full day, and scheduled refresh can replace a fresh snapshot',async()=>{
  const {store}=bucket();let time=1_000,reads=0;
  const load=async()=>result(10+(++reads)),options={now:()=>time};
  assert.equal((await sharedRankingResult(store,'all','same',load,options)).contributors,11);
  time+=23*3600_000;
  assert.equal((await sharedRankingResult(store,'all','same',load,options)).contributors,11);assert.equal(reads,1);
  assert.equal((await sharedRankingResult(store,'all','same',load,{...options,forceRefresh:true})).contributors,12);assert.equal(reads,2);
});
test('a consent change supersedes an in-flight old lease without serving its old totals',async()=>{
  const {store}=bucket();let release!:()=>void;
  const gate=new Promise<void>(resolve=>release=resolve),options={now:()=>1_000};
  const old=sharedRankingResult(store,'all','before',async()=>{await gate;return result(10);},options);
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal((await sharedRankingResult(store,'all','withdrawn',async()=>result(9),options)).contributors,9);
  release();await old;
  assert.equal((await sharedRankingResult(store,'all','withdrawn',async()=>{throw Error('must keep the new snapshot');},options)).contributors,9);
});
test('a stale visitor gets the last consent-matched snapshot without waiting for its single background refresh',async()=>{
  const {store}=bucket();let time=1_000,reads=0,release!:()=>void;
  await sharedRankingResult(store,'all','same',async()=>result(10),{now:()=>time});
  time+=RANKING_SNAPSHOT_DAY+1;
  const gate=new Promise<void>(resolve=>release=resolve),jobs:Promise<unknown>[]=[];
  const options={now:()=>time,background:(job:Promise<unknown>)=>{jobs.push(job);}};
  const load=async()=>{reads++;await gate;return result(12);};
  assert.equal((await sharedRankingResult(store,'all','same',load,options)).contributors,10);
  assert.equal((await sharedRankingResult(store,'all','same',load,options)).contributors,10);
  assert.equal(reads,1);assert.equal(jobs.length,1);
  release();await Promise.all(jobs);
  assert.equal((await sharedRankingResult(store,'all','same',load,options)).contributors,12);
});
test('scheduled refresh failure is reported while a safe previous snapshot remains available',async()=>{
  const {store}=bucket(),options={now:()=>1_000};
  await sharedRankingResult(store,'all','same',async()=>result(10),options);
  const error=console.error;console.error=()=>{};
  try{await assert.rejects(sharedRankingResult(store,'all','same',async()=>{throw Error('D1 failed');},{...options,forceRefresh:true}),/D1 failed/);}
  finally{console.error=error;}
  assert.equal((await sharedRankingResult(store,'all','same',async()=>result(12),options)).contributors,10);
});
test('R2 write throttling waits and retries the same conditional operation without duplicate database scans',async()=>{
  const {store}=bucket();let puts=0,reads=0,time=1_000;const pauses:number[]=[];
  const limited:RankingBucket={get:store.get,async put(...args){if(++puts===1||puts===3)throw Error('R2 TooManyRequests (10058)');return store.put(...args);}};
  const value=await sharedRankingResult(limited,'all','same',async()=>{reads++;return result();},{now:()=>time,wait:async ms=>{pauses.push(ms);time+=ms;}});
  assert.deepEqual(value,result());assert.equal(reads,1);assert.deepEqual(pauses,[1100,1100]);assert.equal(puts,4);
});
test('a cold cohort retries D1 overload once after its resource window, without caching an error',async()=>{
  const {store}=bucket();let time=1_000,reads=0;const pauses:number[]=[];
  const value=await sharedRankingResult(store,'en','current',async()=>{if(++reads===1)throw Error('D1_ERROR: D1 DB is overloaded');return result();},{now:()=>time,wait:async ms=>{pauses.push(ms);time+=ms;}});
  assert.deepEqual(value,result());assert.equal(reads,2);assert.deepEqual(pauses,[10100]);
});

test('consent changes during an R2 throttle stop publication and leave the new epoch free to rebuild', async () => {
  const { store, objects } = bucket();
  let withdrawn = false, puts = 0;
  const limited: RankingBucket = { get: store.get, async put(...args) {
    if (++puts === 2) throw Error('R2 TooManyRequests (10058)');
    return store.put(...args);
  } };
  await assert.rejects(sharedRankingResult(limited, 'en', '1', async () => result(), {
    wait: async () => { withdrawn = true; },
    verifyConsent: async () => {
      if (withdrawn) throw Object.assign(Error('withdrawn'), { code: 'COMMUNITY_CONSENT_CHANGED' });
    },
  }), /withdrawn/);
  assert.deepEqual(JSON.parse(objects.get('community-rankings/v2/en')!.body), {});
  assert.deepEqual(await sharedRankingResult(store, 'en', '2', async () => result(9)), result(9));
});

test('only repeated cold overload defers the same cohort and epoch, and expiry, withdrawal or force can recover', async () => {
  for (const recovery of ['expiry', 'consent', 'force']) {
    const {store, objects} = bucket();
    let time = 1000, loads = 0;
    const options = { now: () => time, wait: async (ms: number) => { time += ms; } };
    const overloaded = async () => {
      loads++;
      throw Error('D1_ERROR: D1 DB is overloaded. SELECT private field');
    };
    const call = () => sharedRankingResult(store, 'en', '1', overloaded, options);
    for (const attempts of [2, 2, 2]) {
      await assert.rejects(call(), (e: unknown) => e instanceof RankingBusy && e.retryAfter === 30);
      assert.equal(loads, attempts);
    }
    assert.deepEqual(JSON.parse(objects.get('community-rankings/v2/en')!.body), { retry: { stamp: '1', until: time + 30_000 } });
    time += 29_500;
    await assert.rejects(call(), (e: unknown) => e instanceof RankingBusy && e.retryAfter === 1);
    assert.equal(loads, 2);
    assert.equal((await sharedRankingResult(store, 'jp', '1', async () => result(12), options)).contributors, 12);
    if (recovery === 'expiry') time += 500;
    const next = await sharedRankingResult(store, 'en', recovery === 'consent' ? '2' : '1', async () => result(9),
      { ...options, forceRefresh: recovery === 'force' });
    assert.deepEqual(next, result(9));
  }
  const {store} = bucket();
  let attempts = 0;
  await assert.rejects(sharedRankingResult(store, 'en', '1', async () => {
    if (++attempts === 1) throw Error('D1 DB is overloaded');
    throw Error('bad catalogue');
  }, { wait: async () => {} }), /bad catalogue/);
  assert.equal((await sharedRankingResult(store, 'en', '1', async () => result())).contributors, 10);
});

test('lease waiters bound R2 reads, check consent after waiting, and see a late scheduled result', async () => {
  for (const finish of [34_000, 40_000]) {
    const {store} = bucket();
    const key = 'community-rankings/v2/all';
    let time = 1000, polls = 0, checks = 0;
    await store.put(key, JSON.stringify({ lease: { stamp: '1', expires: time + 120_000, nonce: 'old' } }));
    const waiter = sharedRankingResult({ ...store, get: async key => { polls++; return store.get(key); } }, 'all', '1',
      async () => assert.fail('no second aggregation'), {
        now: () => time, verifyConsent: async () => { checks++; },
        wait: async ms => {
          assert.ok(ms > 0 && ms <= 2500);
          time += ms;
          if (time >= finish + 1000) await store.put(key, JSON.stringify({ kept: {
            stamp: '1', builtAt: time, expires: time + RANKING_SNAPSHOT_DAY, result: result(15),
          } }));
        },
      });
    if (finish === 34_000) {
      assert.equal((await waiter).contributors, 15);
      assert.equal(checks, 1);
    } else {
      await assert.rejects(waiter, (e: unknown) => e instanceof RankingBusy && e.retryAfter === 5);
      assert.equal(time, 36_000);
    }
    assert.ok(polls <= 24, 'even minimum jitter stays far below 234 reads');
  }
});

test('a waiter whose epoch changed never adopts old totals or replaces a newer lease', async () => {
  const {store, objects} = bucket(), key = 'community-rankings/v2/en';
  const lease = (stamp: string) => JSON.stringify({ lease: { stamp, expires: 121_000, nonce: 'kept' } });
  await store.put(key, lease('1'));
  await assert.rejects(sharedRankingResult(store, 'en', '1', async () => assert.fail('withdrawn'), {
    now: () => 1000,
    wait: async () => { await store.put(key, lease('2')); },
    verifyConsent: async () => { throw Object.assign(Error('withdrawn'), {code: 'COMMUNITY_CONSENT_CHANGED'}); },
  }), { code: 'COMMUNITY_CONSENT_CHANGED' });
  assert.equal(objects.get(key)!.body, lease('2'));
});

test('a waiting split reader checks consent again when only the daily slot saw the withdrawal', async () => {
  const {store} = bucket(), key = 'community-rankings/v2/roster-en';
  const now = () => 1000;
  let epoch = '1';
  await store.put(key, JSON.stringify({ lease: { stamp: epoch, expires: 121_000, nonce: 'old' } }));
  await assert.rejects(sharedRosterResult(store, 'en', epoch, async () => assert.fail('no second scan'), {
    now,
    wait: async () => {
      await store.put(key, JSON.stringify({ kept: { stamp: epoch, builtAt: now(), expires: 120_000,
        result: { contributors: 10, roster: [], rosterProgressReady: true } } }));
      epoch = '2';
      await sharedRankingResult(store, 'en', epoch, async () => ({ ...result(9), rosterProgressReady: true }), {now});
    },
    verifyConsent: async () => { if (epoch !== '1') throw Error('withdrawn during wait'); },
  }), /withdrawn during wait/);
  assert.equal((await sharedRosterResult(store, 'en', epoch, async () => assert.fail('warm'), {now})).roster, null);
});

test('the independent roster lease never populates the full snapshot, and follows the next daily result', async () => {
  const {store, objects} = bucket();
  let loads = 0, time = 1_000;
  const options = {now: () => time};
  const readRoster = () => sharedRosterResult(store, 'en', '1', async () => {
    loads++;
    return { contributors: 10 + loads, roster: [], rosterProgressReady: true };
  }, options);
  assert.deepEqual((await Promise.all([readRoster(), readRoster(), readRoster()])).map(row => row.contributors), [11,11,11]);
  assert.equal(loads, 1);
  assert.deepEqual([...objects.keys()], ['community-rankings/v2/roster-en']);
  assert.equal((await readRoster()).contributors, 11);
  const full = await sharedRankingResult(store, 'en', '1', async () => ({ ...result(21), rosterProgressReady: true, replays: 78 }), options);
  assert.equal(full.replays, 78);
  assert.deepEqual(await readRoster(), { contributors: 21, roster: [], rosterProgressReady: true });
  assert.equal(loads, 1, 'a fresh full snapshot wins over a partial one');
  time += RANKING_SNAPSHOT_DAY;
  assert.equal((await readRoster()).contributors, 12, 'the partial view refreshes without rebuilding replays');
  assert.equal(JSON.parse(objects.get('community-rankings/v2/en')!.body).kept.result.replays, 78);
  assert.equal(loads, 2);
});

test('later kept, lease and retry epochs invalidate older totals before either slot can serve them, even after expiry', async () => {
  const now = 3 * RANKING_SNAPSHOT_DAY;
  const old = { stamp: '9', builtAt: now, expires: now + 1000, result: { ...result(), rosterProgressReady: true } };
  const load = async () => assert.fail('no build or fallback for an obsolete epoch');
  for (const expires of [now - 1, now + 1000]) {
    for (const envelope of [
      { kept: { stamp: '10', expires, builtAt: expires < now ? 0 : now, result: result(9) } },
      { kept: old, lease: { stamp: '10', expires, nonce: 'successor' } },
      { kept: old, retry: { stamp: '10', until: expires } },
    ]) {
      for (const newerSlot of ['en','roster-en']) {
        const {store, objects} = bucket();
        const key = 'community-rankings/v2/' + newerSlot;
        // One direction has a warm roster. The reverse direction has a
        // stale full-slot projection eligible for a background refresh.
        await store.put('community-rankings/v2/roster-en', JSON.stringify({ kept: old }));
        await store.put('community-rankings/v2/en', JSON.stringify({ kept: { ...old, expires: now - 1 } }));
        await store.put(key, JSON.stringify(envelope));
        const before = [...objects];
        const options = { now: () => now, background: () => assert.fail('old background refresh') };
        await assert.rejects(sharedRosterResult(store, 'en', '9', load, options), { code: 'COMMUNITY_CONSENT_CHANGED' });
        await assert.rejects(sharedRankingResult(store, newerSlot, '9', load, options), { code: 'COMMUNITY_CONSENT_CHANGED' });
        assert.deepEqual([...objects], before);
      }
    }
  }
});

test('a newer publication wins during a conditional write of fresh or fallback totals', async () => {
  for (const fallback of [false, true]) {
    const {store, objects} = bucket();
    const key = 'community-rankings/v2/en';
    const time = RANKING_SNAPSHOT_DAY + 1;
    await store.put(key, JSON.stringify({ kept: { stamp: '1', builtAt: 0, expires: time - 1, result: result() } }));
    const latest = JSON.stringify({ kept: { stamp: '2', builtAt: time, expires: time + 1000, result: result(9) } });
    let writes = 0;
    const raced: RankingBucket = { get: store.get, async put(...args) {
      if (++writes === 2) await store.put(key, latest);
      return store.put(...args);
    } };
    await assert.rejects(sharedRankingResult(raced, 'en', '1', async () => {
      if (fallback) throw Error('temporary failure');
      return result();
    }, { now: () => time }), { code: 'COMMUNITY_CONSENT_CHANGED' });
    assert.equal(objects.get(key)!.body, latest);
    assert.deepEqual(await sharedRankingResult(store, 'en', '2', async () => assert.fail('already warm'),
      { now: () => time }), result(9));
  }
});
