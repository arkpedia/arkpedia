import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import type { NextApiRequest, NextApiResponse } from 'next';
import { bannerChoice, decodeBallot, encodeBallot, importGoals, parseBallot, pollBanners, setBannerChoice, stampKey, constrainOwned, activePollBanners, currentBallot, pullIntent, type PollBanner, type Want } from '../../lib/polls/pull-poll';
import type { UpcomingBanner } from '../../lib/pulls/pulls';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import { pullPoll } from '../../lib/polls/pull-poll-api';
import { alignPollWindows } from '../../lib/polls/pull-poll-catalogue';
import { ownedSkipIds, parseOwnedSkips, selectedOwnedOperators } from '../../lib/polls/pull-poll-owned';
import { resultChoices } from '../../lib/polls/pull-poll-share';

const banner:PollBanner={id:'test-pool',name:'Future banner',aliases:['Old title'],start:'2036-12-01',end:'2036-12-15',endAt:null,estimated:true,image:null,operators:['Exusiai','Texas']};
const banners=[banner];
test('an explicit zero Owned count remains visible while older result shapes keep three choices',()=>{
  const legacy={id:banner.id,answers:1,pull:0,maybe:0,skip:1};
  assert.deepEqual(resultChoices(legacy).map(({choice})=>choice),['pull','maybe','skip']);
  assert.deepEqual(resultChoices({...legacy,owned:0}).at(-1),{choice:'owned',count:0,label:'Owned'});
});
test('Owned export labels require a full skip and ownership of every featured operator',()=>{
  const limited={...banner,operators:['Exusiai','Texas','W'],returningOperators:['W']};
  const skipped=setBannerChoice({},limited,'skip');
  const owned={Exusiai:1,Texas:6};
  assert.deepEqual(ownedSkipIds([limited],skipped,owned),[limited.id]);
  assert.deepEqual(ownedSkipIds([limited],skipped,{Exusiai:1,W:6}),[]);
  assert.deepEqual(ownedSkipIds([limited],skipped,{},[limited.id]),[limited.id]);
  assert.deepEqual(parseOwnedSkips([limited.id],[limited],skipped),{[limited.id]:['Exusiai','Texas']});
  const ineligible:Record<string,Want>[]=[{Exusiai:0},{...skipped[limited.id],Texas:-1},{...skipped[limited.id],Exusiai:2}];
  for(const choices of ineligible){
    assert.deepEqual(ownedSkipIds([limited],{[limited.id]:choices},owned,[limited.id]),[]);
  }
  const unknown={...banner,operators:[]};
  const artwork={...unknown,artwork:{description:'Illustration',original:'https://example.com/art'}};
  for(const entry of [unknown,artwork]){
    const ballot=setBannerChoice({},entry,'skip');
    assert.deepEqual(ownedSkipIds([entry],ballot,owned),[]);
    assert.throws(()=>parseOwnedSkips([entry.id],[entry],ballot));
  }
});
test('compact choices apply to all operators; detailed choices survive sharing as custom',()=>{
  let ballot=setBannerChoice({},banner,'pull');
  assert.deepEqual(ballot[banner.id],{Exusiai:1,Texas:1});assert.equal(bannerChoice(ballot[banner.id],banner),'pull');
  ballot=setBannerChoice(ballot,banner,'maybe');assert.deepEqual(ballot[banner.id],{Exusiai:-1,Texas:-1});
  assert.equal(bannerChoice(ballot[banner.id],banner),'maybe');
  ballot[banner.id].Texas=6;assert.equal(bannerChoice(ballot[banner.id],banner),'custom');
  assert.deepEqual(decodeBallot(encodeBallot(ballot),banners),ballot);
  assert.equal(bannerChoice({Exusiai:0},banner),'custom');
  assert.equal(bannerChoice(setBannerChoice(ballot,banner,'skip')[banner.id],banner),'skip');
});
test('planner import matches aliases, preserves potentials and does not mutate planner goals',()=>{
  const goals=[{banner:'Old title',pulls:100,spendOn:'2026-12-15',targets:[{name:'Texas',copies:4}]}];
  assert.deepEqual(importGoals(goals,banners),{[banner.id]:{Exusiai:0,Texas:4}});
  assert.equal(goals[0].targets.length,1);
  assert.deepEqual(importGoals([{banner:'Future banner',pulls:10,spendOn:'2026-12-15'}],banners),{[banner.id]:{Exusiai:1,Texas:1}});
});
test('limited banner Pull includes featured six/five-stars and skips returning limiteds',()=>{
  const returning=['SilverAsh the Reignfrost','Exusiai the New Covenant','Lappland the Decadenza'];
  const scheduled={...banner,sixStars:['Talulah','Тоска'],alsoRatedUp:returning,category:'limited',poolId:'LIMITED_79_0_1'} as unknown as UpcomingBanner;
  const lineup={name:banner.name,pull_type:'limited',six_stars:scheduled.sixStars,five_stars:['Ольга'],four_stars:[],rate_up_six_stars:returning} as unknown as HeadhuntingBanner;
  const limited=pollBanners([scheduled],[lineup])[0];
  assert.deepEqual(limited.returningOperators,returning);
  assert.equal(limited.operators.length,6);
  const choices={Talulah:1,'Тоска':1,...Object.fromEntries(returning.map(name=>[name,0])),'Ольга':1};
  const ballot=setBannerChoice(setBannerChoice({},limited,'maybe'),limited,'pull');
  assert.deepEqual(ballot[limited.id],choices);
  assert.equal(bannerChoice(ballot[limited.id],limited),'pull');
  assert.deepEqual(decodeBallot(encodeBallot(ballot),[limited]),ballot);
  assert.equal(bannerChoice({...ballot[limited.id],[returning[0]]:1},limited),'pull');
  assert.equal(parseBallot({[limited.id]:{[returning[0]]:6}},[limited])[limited.id][returning[0]],6);
  const goal={banner:limited.name,spendOn:limited.end,pulls:100};
  assert.deepEqual(importGoals([goal],[limited])[limited.id],choices);
  assert.equal(importGoals([{...goal,targets:[{name:returning[0],copies:3}]}],[limited])[limited.id][returning[0]],3);
  const regular=pollBanners([{...scheduled,category:'standard'}],[])[0];
  assert.equal(setBannerChoice({},regular,'pull')[regular.id].Talulah,1);assert.equal(setBannerChoice({},regular,'pull')[regular.id][returning[0]],-1);
});
test('ballots reject injected operators, unknown banners, nonintegers and oversized shares',()=>{
  for(const value of [{wrong:{Texas:1}},{[banner.id]:{Unknown:1}},{[banner.id]:{Texas:7}},{[banner.id]:{Texas:1.5}},{[banner.id]:{Texas:'1'}}])assert.throws(()=>parseBallot(value,banners));
  assert.throws(()=>decodeBallot('a'.repeat(50001),banners));
  assert.deepEqual(parseBallot({[banner.id]:{}},banners),{});
});
function harness(catalogue=banners){
  let scans=0;
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
  for(const file of fs.readdirSync('migrations/accounts').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(fs.readFileSync(`migrations/accounts/${file}`,'utf8'));
  const prepare=(sql:string,args:unknown[]=[])=>({bind:(...values:unknown[])=>prepare(sql,values),first:async()=>sqlite.prepare(sql).get(...args as never[])??null,run:async()=>sqlite.prepare(sql).run(...args as never[]),all:async()=>{if(sql.includes('json_each'))scans++;return {results:sqlite.prepare(sql).all(...args as never[])};}});
  const db={prepare,batch:async(statements:ReturnType<typeof prepare>[])=>Promise.all(statements.map(s=>s.all()))} as unknown as D1Database;
  async function call(owner:string|null,method='GET',body?:unknown,cookie='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',query:Record<string,string>={}){
    let status=200,result:any;const headers:Record<string,string>={};
    const response={setHeader:(key:string,value:string)=>{headers[key]=value;},status:(n:number)=>{status=n;return response;},json:(v:unknown)=>{result=v;return response;}};
    await pullPoll({method,cookies:{'__Host-arkpedia-pull-poll':cookie},body,query} as unknown as NextApiRequest,response as unknown as NextApiResponse,db,owner,{catalogue:async()=>({banners:catalogue})});
    return {status,result,headers};
  }
  return {sqlite,db,call,scans:()=>scans};
}
test('anonymous submissions persist, update atomically and reject stale revisions and account changes',async()=>{
  const h=harness();try{
    const fresh=await h.call(null,'GET',undefined,'');assert.equal(fresh.status,200);assert.match(fresh.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
    assert.equal((await h.call(null,'PUT',{owner:null,revision:0,choices:{}} , '')).status,409);
    const choices=setBannerChoice({},banner,'pull');
    const first=await h.call(null,'PUT',{owner:null,revision:0,choices});assert.equal(first.status,200);assert.equal(first.result.revision,1);
    assert.deepEqual((await h.call(null)).result.choices,choices);
    assert.equal((await h.call(null,'PUT',{owner:null,revision:0,choices})).status,409);
    assert.equal((await h.call(null,'PUT',{owner:'other',revision:1,choices})).status,409);
    assert.equal((await h.call(null,'PUT',{owner:null,revision:1,choices:{bad:{Texas:2}}})).status,400);
    const updated=await h.call(null,'PUT',{owner:null,revision:1,choices:setBannerChoice({},banner,'skip')});assert.equal(updated.status,200);assert.equal(updated.result.revision,2);
    assert.equal((await h.call(null,'GET',undefined,'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb')).result.revision,0);
  }finally{h.sqlite.close();}
});
test('explicit account submission replaces this browser’s anonymous entry; deletion cascades',async()=>{
  const h=harness();try{
    const choices=setBannerChoice({},banner,'maybe');
    await h.call(null,'PUT',{owner:null,revision:0,choices});
    h.sqlite.prepare('INSERT INTO "user"(id,name,email,createdAt,updatedAt)VALUES(?,?,?,?,?)').run('u','Test','u@example.invalid','2026-01-01','2026-01-01');
    assert.equal((await h.call('u','PUT',{owner:'u',revision:0,choices})).status,200);
    assert.equal(h.sqlite.prepare('SELECT count(*) n FROM pull_poll_ballot').get()?.n,1);
    assert.equal((await h.call('u')).result.revision,1);
    h.sqlite.prepare('DELETE FROM "user" WHERE id=?').run('u');
    assert.equal(h.sqlite.prepare('SELECT count(*) n FROM pull_poll_ballot').get()?.n,0);
  }finally{h.sqlite.close();}
});

test('full banner rosters include featured five- and four-star operators',async()=>{
  const {pollBanners}=await import('../../lib/polls/pull-poll');
  const {getPullSchedule}=await import('../../lib/pulls/schedule');
  const {getAllHeadhuntingBanners}=await import('../../lib/gacha/headhuntingBannerData');
  const schedule=getPullSchedule(),lineups=getAllHeadhuntingBanners();
  const full=pollBanners(schedule,lineups);
  const match=full.find(b=>lineups.some(row=>row.name===b.name&&row.five_stars.length));
  assert.ok(match);
  const raw=lineups.find(b=>b.name===match.name)!;
  assert.ok(raw.five_stars.every(name=>match.operators.includes(name)));
});

test('anonymous writes have a browser-scoped rate limit without requiring an account row',async()=>{
  const h=harness();try{
    const choices=setBannerChoice({},banner,'pull');
    for(let revision=0;revision<10;revision++)assert.equal((await h.call(null,'PUT',{owner:null,revision,choices})).status,200);
    assert.equal((await h.call(null,'PUT',{owner:null,revision:10,choices})).status,429);
    assert.equal((await h.call(null)).result.revision,10);
  }finally{h.sqlite.close();}
});


test('public results count mixed choices and potentials without exposing ballot identities',async()=>{
  const h=harness();try{
    await h.call(null,'PUT',{owner:null,revision:0,choices:{[banner.id]:{Exusiai:1,Texas:-1}}});
    await h.call(null,'PUT',{owner:null,revision:0,choices:setBannerChoice({},banner,'skip')},'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb');
    await h.call(null,'PUT',{owner:null,revision:0,choices:{[banner.id]:{Exusiai:6}}},'cccccccc-cccc-4ccc-cccc-cccccccccccc');
    const {result}=await h.call(null,'GET',undefined,'',{view:'results'});
    assert.equal(JSON.stringify((await h.call('another-reader','GET',undefined,'',{view:'results'})).result),JSON.stringify(result));
    assert.equal(h.scans(),2,'both aggregate queries run only on the shared snapshot refresh');
    assert.equal(result.ballots,3);assert.deepEqual(result.banners.map((r:any)=>({...r})),[{id:banner.id,answers:3,pull:2,maybe:0,skip:1,owned:0}]);
    const op=result.operators.find((r:any)=>r.name==='Exusiai');assert.equal(op.want,2);assert.equal(op.totalPotential,7);assert.equal(op.maxPotential,1);assert.deepEqual(op.potentials,[1,0,0,0,0,1]);
    assert.ok(!JSON.stringify(result).includes('voter'));assert.ok(!JSON.stringify(result).includes('aaaa'));
  }finally{h.sqlite.close();}
});
test('Owned is counted once alongside Skip and does not reclassify off-banner operators or old ballots',async()=>{
  const limited={...banner,operators:[...banner.operators,'W'],returningOperators:['W']};
  const h=harness([limited]);
  try {
    const choices=setBannerChoice({},limited,'skip');
    const ownedBanners=[limited.id];
    h.sqlite.prepare('INSERT INTO pull_poll_ballot(poll,voter,choices,revision) VALUES(?,?,?,1)')
      .run('pull-or-skip-v1','guest:bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',JSON.stringify(choices));
    const body={owner:null,revision:0,choices,ownedBanners};
    for(const invalid of [{...body,ownedBanners:['missing']},{...body,ownedBanners:{[limited.id]:true}},{...body,choices:setBannerChoice({},limited,'maybe')}]){
      assert.equal((await h.call(null,'PUT',invalid)).status,400);
    }
    assert.deepEqual((await h.call(null,'PUT',body)).result.ownedBanners,ownedBanners);
    assert.deepEqual((await h.call(null)).result.ownedBanners,ownedBanners);
    assert.equal((await h.call(null,'PUT',{...body,ownedBanners:[]})).status,409);
    const results=async()=>JSON.parse(JSON.stringify((await h.call(null,'GET',undefined,'',{view:'results'})).result));
    const result=await results();
    assert.deepEqual(result.banners,[{id:limited.id,answers:2,pull:0,maybe:0,skip:1,owned:1}]);
    assert.deepEqual(result.operators.map(({name,no,owned}: {name:string;no:number;owned:number})=>[name,no,owned]),[
      ['Exusiai',1,1],['Texas',1,1],['W',2,0],
    ]);
    assert.equal((await h.call(null,'PUT',{...body,revision:1,choices:setBannerChoice({},limited,'pull'),ownedBanners:[]})).status,200);
    h.sqlite.exec('UPDATE poll_result_snapshot SET refreshedAt=0');
    assert.deepEqual((await results()).banners,[{id:limited.id,answers:2,pull:1,maybe:0,skip:1,owned:0}]);
  }finally{h.sqlite.close();}
});
test('a guest can reclassify a legacy skip one operator at a time',async()=>{
  const limited={...banner,operators:[...banner.operators,'W'],returningOperators:['W']};
  const h=harness([limited]);
  try {
    const body={owner:null,choices:setBannerChoice({},limited,'skip')};
    const submit=(revision:number,ownedOperators?:Record<string,string[]>)=>h.call(null,'PUT',{...body,revision,ownedOperators});
    assert.equal((await submit(0)).status,200);
    for(const invalid of [{[limited.id]:['Unknown']},{missing:['Exusiai']}]){
      assert.equal((await submit(1,invalid as Record<string,string[]>)).status,400);
    }
    const partial={[limited.id]:['Exusiai']};
    assert.equal((await submit(1,partial)).status,200);
    const saved=(await h.call(null)).result;
    assert.deepEqual(saved.ownedOperators,partial);
    assert.deepEqual(saved.ownedBanners,[]);
    const results=async()=>{
      h.sqlite.exec('UPDATE poll_result_snapshot SET refreshedAt=0');
      return JSON.parse(JSON.stringify((await h.call(null,'GET',undefined,'',{view:'results'})).result));
    };
    const counts=await results();
    assert.deepEqual(counts.banners,[{id:limited.id,answers:1,pull:0,maybe:0,skip:1,owned:0}]);
    assert.deepEqual(counts.operators.map(({name,no,owned}: {name:string;no:number;owned:number})=>[name,no,owned]),[
      ['Exusiai',0,1],['Texas',1,0],['W',1,0],
    ]);
    assert.equal((await submit(2,{[limited.id]:limited.operators.slice(0,2)})).status,200);
    assert.deepEqual((await results()).banners,[{id:limited.id,answers:1,pull:0,maybe:0,skip:0,owned:1}]);
    assert.equal((await submit(3,{})).status,200);
    assert.deepEqual((await results()).banners,counts.banners);
  } finally { h.sqlite.close(); }
});
test('a skipped returning limited counts as Owned individually without changing the banner verdict',async()=>{
  const limited={...banner,operators:[...banner.operators,'W'],returningOperators:['W']};
  const h=harness([limited]);
  try {
    const choices=setBannerChoice({},limited,'pull');
    const ownedOperators={[limited.id]:['W']};
    const body={owner:null,revision:0,choices,ownedOperators};
    for(const answer of [-1,1,undefined]){
      const row={...choices[limited.id],W:answer};
      if(answer===undefined)delete row.W;
      assert.equal((await h.call(null,'PUT',{...body,choices:{[limited.id]:row}})).status,400);
    }
    assert.equal((await h.call(null,'PUT',body)).status,200);
    const saved=(await h.call(null)).result;
    assert.deepEqual(saved.ownedOperators,ownedOperators);
    assert.deepEqual(saved.ownedBanners,[]);
    const result=(await h.call(null,'GET',undefined,'',{view:'results'})).result;
    assert.deepEqual({...result.banners[0]},{id:limited.id,answers:1,pull:1,maybe:0,skip:0,owned:0});
    const w=result.operators.find((row:{name:string})=>row.name==='W');
    assert.deepEqual([w.answers,w.no,w.owned],[1,0,1]);
    const skipped=setBannerChoice({},limited,'skip');
    assert.deepEqual((await h.call(null,'PUT',{...body,revision:1,choices:skipped})).result.ownedBanners,[]);
  }finally{h.sqlite.close();}
});

test('returning ownership follows skips through a linked plan without adding a copy goal',async()=>{
  const {pollIntoPlanner,plannerIntoPoll,emptyPullPlan}=await import('../../lib/polls/pull-poll-sync');
  const limited={...banner,operators:[...banner.operators,'W'],returningOperators:['W']};
  const entries=[limited],roster={W:3},ownership={[limited.id]:['W']};
  const choices=setBannerChoice({},limited,'pull',roster);
  assert.deepEqual(selectedOwnedOperators(entries,choices,roster,{}),ownership);
  assert.deepEqual(selectedOwnedOperators(entries,choices,{},ownership),ownership);
  const plan=pollIntoPlanner(emptyPullPlan(),choices,entries,roster);
  assert.deepEqual(plan.goals[0].targets,[{name:'Exusiai',copies:1},{name:'Texas',copies:1}]);
  const target={...plan.goals[0],targets:[{name:'W',copies:2}]};
  const wanted=plannerIntoPoll(choices,{...plan,goals:[target]},entries,roster);
  assert.equal(wanted[limited.id].W,5);
  assert.deepEqual(selectedOwnedOperators(entries,wanted,roster,ownership),{});
  assert.deepEqual(selectedOwnedOperators(entries,plannerIntoPoll(wanted,plan,entries,roster),roster,{}),ownership);
});

test('withdrawing a shared roster reverts inferred ownership and preserves explicit choices',async()=>{
  const h=harness();
  try {
    h.sqlite.exec(`INSERT INTO "user"(id,name,email,emailVerified,createdAt,updatedAt) VALUES('doctor','Doctor','test@example.com',1,0,0);
      INSERT INTO community_account(userId,listingId,server,importedAt,mutationId,stats,shareTag,openRequests,updatedAt)
      VALUES('doctor','listing','en','2026-11-01','mutation',1,0,0,'2026-11-01');`);
    const choices=setBannerChoice({},banner,'skip');
    assert.equal((await h.call('doctor','PUT',{owner:'doctor',revision:0,choices})).status,200);
    await h.call(null,'GET',undefined,'',{view:'results'});
    const seed=()=>h.sqlite.prepare("INSERT INTO pull_poll_owned_backfill VALUES('doctor',?,?)")
      .run((h.sqlite.prepare("SELECT revision FROM pull_poll_ballot WHERE userId='doctor'").get() as {revision:number}).revision,
        JSON.stringify({[banner.id]:banner.operators}));
    seed();
    assert.deepEqual((await h.call('doctor')).result.ownedBanners,[banner.id]);
    assert.equal((await h.call(null,'GET',undefined,'',{view:'results'})).result.banners[0].owned,1);
    h.sqlite.exec("UPDATE community_account SET stats=0 WHERE userId='doctor'");
    assert.deepEqual((await h.call('doctor')).result.ownedBanners,[]);
    assert.equal((await h.call(null,'GET',undefined,'',{view:'results'})).result.banners[0].skip,1);

    h.sqlite.exec("UPDATE community_account SET stats=1 WHERE userId='doctor'");
    seed();
    const previous=(await h.call('doctor')).result;
    const confirm=await h.call('doctor','PUT',{owner:'doctor',revision:previous.revision,choices,ownedOperators:{[banner.id]:banner.operators}});
    assert.equal(confirm.status,200);
    assert.equal(h.sqlite.prepare('SELECT count(*) n FROM pull_poll_owned_backfill').get()?.n,0);
    h.sqlite.exec("DELETE FROM community_account WHERE userId='doctor'");
    assert.deepEqual((await h.call('doctor')).result.ownedBanners,[banner.id]);
  } finally {h.sqlite.close();}
});
test('classified banners accept an explicit banner vote without inventing operator goals',()=>{
  const pending={...banner,operators:[],newOperators:[],sixStars:[]};assert.equal(bannerChoice(setBannerChoice({},pending,'pull')[pending.id],pending),'pull');const ballot=setBannerChoice({},pending,'maybe');
  assert.equal(bannerChoice(ballot[pending.id],pending),'maybe');assert.deepEqual(parseBallot(ballot,[pending]),ballot);
  assert.throws(()=>parseBallot({[pending.id]:{Exusiai:1}},[pending]));
});
test('planner sync preserves resources, budgets, other goals and local Maybe choices',async()=>{
  const {emptyPullPlan,pollIntoPlanner,plannerIntoPoll}=await import('../../lib/polls/pull-poll-sync');
  const plan={...emptyPullPlan(),orundum:'12345',goals:[{banner:banner.name,spendOn:banner.end,pulls:88,targets:[{name:'Exusiai',copies:2}]},{banner:'Other',spendOn:'2027-01-01',pulls:50}]};
  const ballot={[banner.id]:{Exusiai:4 as const,Texas:-1 as const}};
  const next=pollIntoPlanner(plan,ballot,banners);assert.equal(next.orundum,'12345');assert.equal(next.goals[0].pulls,88);assert.deepEqual(next.goals[0].targets,[{name:'Exusiai',copies:4}]);assert.deepEqual(next.goals[1],plan.goals[1]);assert.equal(plan.goals[0].targets![0].copies,2);
  const restored=plannerIntoPoll(ballot,{...next,goals:[{...next.goals[0],targets:[{name:'Exusiai',copies:6}]}]},banners);assert.deepEqual(restored,{[banner.id]:{Exusiai:6,Texas:-1}});
  assert.equal(pollIntoPlanner(next,{[banner.id]:{}},banners).goals.length,1);
  assert.deepEqual(plannerIntoPoll(ballot,{...plan,goals:[]},banners),{[banner.id]:{Exusiai:0,Texas:-1}});
});

test('only debut, limited and event-rerun banners enter the poll; old rate-ups remain optional',async()=>{
  const {getPullSchedule}=await import('../../lib/pulls/schedule');const {getAllHeadhuntingBanners}=await import('../../lib/gacha/headhuntingBannerData');
  const catalogue=pollBanners(getPullSchedule(),getAllHeadhuntingBanners());
  assert.ok(catalogue.length>0);assert.ok(catalogue.every(b=>!/Kernel|Standard Pool|Joint Operation|Orienteering|Locating/i.test(b.name)));
  const chaos=catalogue.find(b=>b.name==='Deterministic Chaos')!;assert.ok(chaos);assert.deepEqual(chaos.newOperators,['Aphrissa','Pedro']);
  const returning=chaos.operators.filter(name=>!chaos.newOperators?.includes(name));assert.equal(returning.length,1);
  const [oldRateUp]=returning;
  const ballot=setBannerChoice({},chaos,'pull');assert.deepEqual(ballot[chaos.id],{Aphrissa:1,Pedro:1,[oldRateUp]:-1});
  assert.equal(bannerChoice({...ballot[chaos.id],Pedro:0,[oldRateUp]:0},chaos),'pull');
  const rerun=catalogue.find(b=>b.rerun)!;assert.ok(rerun);assert.ok(Object.values(setBannerChoice({},rerun,'pull')[rerun.id]).every(w=>w===0||w===1));
});
test('five-star goals only become Dolphin at P6, and ownership raises the target floor',()=>{
  const b={...banner,sixStars:['Exusiai'],newOperators:['Exusiai','Texas']};const portraits={Exusiai:{icon:null,rarity:6},Texas:{icon:null,rarity:5}};
  for(const p of [1,2,3,4,5] as const)assert.equal(stampKey({Exusiai:1,Texas:p},b,portraits),'pull');
  assert.equal(stampKey({Exusiai:1,Texas:6},b,portraits),'dolphin');
  const owned={Exusiai:5,Texas:6};const ballot=setBannerChoice({},b,'pull',owned);assert.deepEqual(ballot[b.id],{Exusiai:6,Texas:0});
  assert.equal(bannerChoice(ballot[b.id],b,owned),'pull');assert.equal(stampKey(ballot[b.id],b,portraits,owned),'pull');
  assert.deepEqual(constrainOwned({[b.id]:{Exusiai:2,Texas:-1}},owned),{[b.id]:{Exusiai:6,Texas:-1}});
});
test('exact closing instants remove banners and historical drafts prune safely',()=>{
  const end='2026-12-15T15:59:59Z',b={...banner,endAt:end};assert.equal(activePollBanners([b],Date.parse(end)-1).length,1);assert.equal(activePollBanners([b],Date.parse(end)).length,0);
  assert.deepEqual(currentBallot({expired:{Old:6},[banner.id]:{Texas:2}},banners),{[banner.id]:{Texas:2}});
});

test('poll exports and older ballots inherit planner timing without replacing roster or vote identity', async () => {
  const { getPullSchedule } = await import('../../lib/pulls/schedule');
  const source = getPullSchedule().find(b => b.name.includes('Persona 3 Reload'))!;
  const [card] = pollBanners([source]);
  const old = { ...card, end: '2027-03-05', endAt: '2027-03-05T11:00:00Z', releaseTiming: undefined };
  const [aligned] = alignPollWindows([old], [source]);
  assert.deepEqual(aligned, card);
  assert.equal(aligned.operators, old.operators);
  assert.equal(aligned.id, source.poolId);
  assert.equal(aligned.releaseTiming, 'cn-estimate');
  assert.equal(aligned.endAt, source.endAt);
  assert.equal(activePollBanners([aligned], Date.parse(source.endAt!) - 1).length, 1);
  assert.equal(activePollBanners([aligned], Date.parse(source.endAt!)).length, 0);
  assert.equal(old.end, '2027-03-05');
  for (const releaseTiming of ['confirmed', 'datamined', 'estimated'] as const) {
    const banner = { ...source, releaseTiming, datesEstimated: true };
    const [published] = pollBanners([banner]);
    assert.equal(published.releaseTiming, releaseTiming);
    assert.equal(published.estimated, releaseTiming === 'estimated');
    assert.deepEqual(alignPollWindows([old], [banner]), [published]);
  }
});

test('owned target potentials round-trip as additional planner copies',async()=>{
  const {pollIntoPlanner,plannerIntoPoll,emptyPullPlan}=await import('../../lib/polls/pull-poll-sync');
  const owned={Exusiai:5};const ballot={[banner.id]:{Exusiai:6 as const,Texas:-1 as const}};
  const plan=pollIntoPlanner({...emptyPullPlan(),orundum:'5000'},ballot,banners,owned);
  assert.deepEqual(plan.goals[0].targets,[{name:'Exusiai',copies:1}]);assert.equal(plan.orundum,'5000');
  assert.deepEqual(plannerIntoPoll(ballot,plan,banners,owned),ballot);
});

test('compact share intentions classify partial Maybe/Skip plans without inventing a Pull',()=>{
  assert.equal(pullIntent({Exusiai:0,Texas:-1}),'maybe');assert.equal(pullIntent({Texas:0}),'skip');assert.equal(pullIntent({Exusiai:2,Texas:-1}),'pull');assert.equal(pullIntent({}),'');
});

test('OAuth submission intent is tab-bound, short-lived and tied to the confirmed draft',async()=>{
  const {submissionIntent,submissionReturnPath,SUBMISSION_TTL}=await import('../../lib/polls/pull-poll-submission');
  const nonce='11111111-1111-4111-8111-111111111111',now=Date.parse('2036-12-02T12:00:00Z'),choices=setBannerChoice({},banner,'pull'),raw=JSON.stringify({nonce,createdAt:now,choices});
  assert.deepEqual(submissionIntent(raw,nonce,banners,now)?.choices,choices);
  const ownedOperators={[banner.id]:['Exusiai']},skip=setBannerChoice({},banner,'skip');
  assert.deepEqual(submissionIntent(JSON.stringify({nonce,createdAt:now,choices:skip,ownedOperators}),nonce,banners,now)?.ownedOperators,ownedOperators);
  assert.equal(submissionIntent(JSON.stringify({nonce,createdAt:now,choices,ownedOperators}),nonce,banners,now),null);
  assert.equal(submissionIntent(raw,'22222222-2222-4222-8222-222222222222',banners,now),null);assert.equal(submissionIntent(null,nonce,banners,now),null);assert.equal(submissionIntent(raw,nonce,banners,now+SUBMISSION_TTL+1),null);
  const path=submissionReturnPath('/polls/pull-or-skip?display=detailed#plan=abc',nonce);assert.ok(path.startsWith('/polls/pull-or-skip?'));assert.ok(path.includes(`pollSubmit=${nonce}`));assert.ok(path.endsWith('#plan=abc'));assert.ok(submissionReturnPath('/polls/pull-or-skip',nonce,true).includes('signin=failed'));
});
test('share pictures count additional copies, omit unplanned operators and use readable names',async()=>{
  const {shareOperatorCopies}=await import('../../lib/polls/pull-poll-share');const name='Violet Mizutsune Orchid',b={...banner,operators:[name,'Texas']};
  assert.deepEqual(shareOperatorCopies(b,{[name]:6,Texas:-1},{[name]:5}),[{name,copies:1,label:'1× Orchid'}]);assert.equal(shareOperatorCopies(b,{[name]:6})[0].label,'6× Orchid');assert.deepEqual(shareOperatorCopies(b,{[name]:6},{[name]:6}),[]);
});

test('detailed share pictures include Maybe operators beside planned additional copies',async()=>{
  const {shareOperatorInterests}=await import('../../lib/polls/pull-poll-share');
  const b={...banner,operators:['Violet Mizutsune Orchid','Texas','Exusiai']};
  assert.deepEqual(shareOperatorInterests(b,{'Violet Mizutsune Orchid':6,Texas:-1,Exusiai:0},{'Violet Mizutsune Orchid':5}),[
    {name:'Violet Mizutsune Orchid',copies:1,label:'1× Orchid',interest:'pull'},
    {name:'Texas',copies:0,label:'Texas',interest:'maybe'},
  ]);
});

test('mixed Maybe and Don’t Want choices stay Tempted when no copies are planned',()=>{
  assert.equal(stampKey({Exusiai:-1,Texas:0},banner,{}),'maybe');
  assert.equal(stampKey({Exusiai:0,Texas:-1},banner,{}),'maybe');
  assert.equal(stampKey({Exusiai:-1},banner,{}),'maybe');
  assert.equal(stampKey({Exusiai:2,Texas:-1},banner,{}),'dolphin');
  assert.equal(stampKey({Exusiai:0,Texas:0},banner,{}),'skip');
});

test('ownership matches the exact banner key for legacy, partial and missing reports',async()=>{
  const {pullPollResults}=await import('../../lib/polls/pull-poll-results');
  const h=harness();
  try{
    const ids=['a.b','a"b','a[b]','雪','a\\b'];
    const insert=h.sqlite.prepare('INSERT INTO pull_poll_ballot(poll,voter,choices,ownedOperators,revision) VALUES(?,?,?,?,1)');
    const choices=JSON.stringify(Object.fromEntries(ids.map(id=>[id,{Texas:0,W:0}])));
    const owned=JSON.stringify({[ids[0]]:['Texas'],[ids[1]]:{bannerOwned:false,operators:['W']},
      [ids[2]]:{bannerOwned:true,operators:['Texas','W']},[ids[3]]:[],[ids[4]]:['W']});
    insert.run('pull-or-skip-v1','one',choices,owned);
    insert.run('pull-or-skip-v1','two',choices,'{}');
    insert.run('another','one',choices,owned);
    const result=await pullPollResults(h.db);
    assert.equal(result.ballots,2);
    assert.deepEqual(ids.map(id=>result.banners.find(r=>r.id===id)?.owned),[1,0,1,1,1]);
    for(const [name,expected] of [['Texas',[1,0,1,0,0]],['W',[0,1,1,0,1]]] as const){
      assert.deepEqual(ids.map(id=>result.operators.find(r=>r.banner===id&&r.name===name)?.owned),expected);
    }
  }finally{h.sqlite.close();}
});
