import type { D1Database } from '@cloudflare/workers-types';
import type { ApiMetrics } from '@/lib/server/apiMetrics';
import { communityStages } from './catalogues';
import { ownershipQueries, statisticsOperators, type OwnershipSample } from './ownership';
import { COMMUNITY_MIN_SAMPLE } from './model';

export interface StageClear {stageId:string;clears:number;slug:string;code:string;name:string;image:string|null}
interface RosterProgress { built:number|null; module:number|null; m3:number|null; full:number|null; max:number|null }
export interface RosterRanking { operator:string; contributors?:number; owned:number; builds:number; e2:number; m9:number; m3?:number[]; unraised:number; maxed:number; progress?:RosterProgress }
interface RosterAggregate extends Omit<RosterRanking,'m3'|'progress'> {
  m3_0:number;m3_1:number;m3_2:number;promotionKnown:number;e1:number;anyM3:number;m6:number;
  moduleKnown:number;anyModule:number;max30:number;max55:number;max70:number;max80:number;
}
interface ReplayRanking { charId:string; skill:number|null; squads:number; deployed:number; deployments:number; activations:number; benched:number }
export interface CommunityRankings { contributors:number; roster:RosterRanking[]|null; rosterProgressReady?:true; replayContributors:number; replays:number; battles:ReplayRanking[]|null; clearContributors?:number; clearRecords?:number; clearedStages?:number; stageClears?:StageClear[]|null; stageCoverage?:{operator:string;stages:number}[]|null; source?:'production-snapshot'|'daily-snapshot';capturedAt?:string }
export type CommunityRosterRankings = Pick<CommunityRankings,'contributors'|'roster'>;

const rate = (count:number, sample:number) => sample ? 100 * count / sample : null;

function rosterRanking(row:RosterAggregate, rarity:number|null|undefined):RosterRanking {
  const {m3_0,m3_1,m3_2,promotionKnown,e1,anyM3,m6,moduleKnown,anyModule,max30,max55,max70,max80,...base}=row;
  const ranking={...base,m3:[m3_0,m3_1,m3_2]};
  if(!rarity||rarity<1||rarity>6)return ranking;
  const maxed=[max30,max30,max55,max70,max80,row.maxed][rarity-1];
  return {...ranking,progress:{
    built:rarity<3?rate(maxed,row.builds):rate(rarity===3?e1:row.e2,promotionKnown),
    module:rarity>=4?rate(anyModule,moduleKnown):null,
    m3:rarity>=4?rate(anyM3,row.e2):null,
    full:rarity>=4?rate(rarity===6?row.m9:m6,row.e2):null,
    max:rate(maxed,row.builds),
  }};
}

/** The same grouped opt-in aggregates used by the full daily snapshot. */
export async function readCommunityRoster(db:D1Database,server:string,operators?:Awaited<ReturnType<typeof statisticsOperators>>,metric?:ApiMetrics):Promise<CommunityRosterRankings & {rosterProgressReady:true}>{
  if(!operators)metric?.phase('content.catalogue');
  const catalogue=operators??await statisticsOperators();
  const {samples,owners}=ownershipQueries(db,server,catalogue);
  metric?.phase('d1.roster');
  const [population,aggregates]=await db.batch<OwnershipSample | RosterAggregate>([samples,owners(`o.operator,count(*) owned,count(CASE WHEN o.elite IS NOT NULL AND o.level IS NOT NULL THEN 1 END) builds,
    count(o.elite) promotionKnown,
    sum(CASE WHEN o.elite=1 THEN 1 ELSE 0 END) e1,
    sum(CASE WHEN o.elite=2 THEN 1 ELSE 0 END) e2,
    sum(CASE WHEN o.elite=2 AND (o.m0=3 OR o.m1=3 OR o.m2=3) THEN 1 ELSE 0 END) anyM3,
    sum(CASE WHEN o.elite=2 AND o.m0=3 AND o.m1=3 THEN 1 ELSE 0 END) m6,
    sum(CASE WHEN o.elite=2 AND o.m0=3 AND o.m1=3 AND o.m2=3 THEN 1 ELSE 0 END) m9,
    sum(CASE WHEN o.elite=2 AND o.m0=3 THEN 1 ELSE 0 END) m3_0,
    sum(CASE WHEN o.elite=2 AND o.m1=3 THEN 1 ELSE 0 END) m3_1,
    sum(CASE WHEN o.elite=2 AND o.m2=3 THEN 1 ELSE 0 END) m3_2,
    sum(CASE WHEN o.elite=0 AND o.level=1 THEN 1 ELSE 0 END) unraised,
    sum(CASE WHEN o.elite=2 AND o.modules IS NOT NULL THEN 1 ELSE 0 END) moduleKnown,
    sum(CASE WHEN o.elite=2 AND o.modules IS NOT NULL AND o.modules<>'{}' THEN 1 ELSE 0 END) anyModule,
    sum(CASE WHEN o.elite=0 AND o.level=30 THEN 1 ELSE 0 END) max30,
    sum(CASE WHEN o.elite=1 AND o.level=55 THEN 1 ELSE 0 END) max55,
    sum(CASE WHEN o.elite=2 AND o.level=70 THEN 1 ELSE 0 END) max70,
    sum(CASE WHEN o.elite=2 AND o.level=80 THEN 1 ELSE 0 END) max80,
    sum(CASE WHEN o.elite=2 AND o.level=90 THEN 1 ELSE 0 END) maxed`,true)]);
  const counts=new Map((population.results as OwnershipSample[]).map(row=>[row.operator,row.contributors]));
  const contributors=counts.get('')??0;
  if(contributors<COMMUNITY_MIN_SAMPLE)return {contributors,roster:null,rosterProgressReady:true};
  const builds=new Map((aggregates.results as RosterAggregate[]).map(row=>[row.operator,row]));
  const roster=catalogue.map(({name,rarity})=>{
    const row=builds.get(name);
    return {contributors:counts.get(name)??0,...(row?rosterRanking(row,rarity):{
      operator:name,owned:0,builds:0,e2:0,m9:0,m3:[0,0,0],unraised:0,maxed:0,
    })};
  });
  return {contributors,roster,rosterProgressReady:true};
}

/** Fixed aggregate projections only. Private replay payloads and identities never leave D1. */
export async function communityRankings(db:D1Database,server:string,stage:string,{paceBulkReads=false,metric}:{paceBulkReads?:boolean;metric?:ApiMetrics}={}):Promise<CommunityRankings>{
  metric?.phase('content.catalogue');
  const [stages,operators]=await Promise.all([communityStages(),statisticsOperators()]);
  const args=server==='all'?[]:[server];
  // Existing community consent includes archived game accounts. Deduplicate each
  // game-account/stage pair even if it was uploaded by multiple Arkpedia users.
  const summaries=`FROM auto_deploy_summary r JOIN community_account a ON a.userId=r.userId
    WHERE a.stats=1${server==='all'?'':' AND substr(r.namespace,1,2)=?'}${stage?' AND r.stageId=?':''}`;
  const eligible=`WITH eligible AS (SELECT r.userId,r.namespace,r.stageId,row_number() OVER(PARTITION BY r.namespace,r.stageId ORDER BY r.updatedAt DESC,r.userId) pick
    ${summaries}),
    runs AS (SELECT * FROM eligible WHERE pick=1)`;
  const replayArgs=[...args,...(stage?[stage]:[])];
  // Coverage needs distinct pairs only. Resolve the latest upload and its
  // deterministic tie-break below, where the actual run contents matter.
  metric?.phase('d1.coverage');
  const coverage=await db.prepare(`SELECT count(*) contributors,coalesce(sum(n),0) replays FROM (
    SELECT count(DISTINCT r.stageId) n ${summaries} GROUP BY r.namespace
  )`).bind(...replayArgs).first<{contributors:number;replays:number}>();
  const roster=await readCommunityRoster(db,server,operators,metric);
  const hasReplaySample=(coverage?.contributors??0)>=COMMUNITY_MIN_SAMPLE;
  // Large scheduled rebuilds scan replay rows in several separate phases.
  // Give D1's ten-second resource window time to clear between those phases.
  const paceReplayPhase=paceBulkReads&&hasReplaySample;
  const pause=()=>{metric?.phase('d1.backoff');return new Promise(resolve=>setTimeout(resolve,11_000));};
  if(paceReplayPhase)await pause();
  metric?.phase('d1.battles');
  const battles=!hasReplaySample?null:(await db.prepare(`${eligible} SELECT json_extract(j.value,'$.charId') charId,json_extract(j.value,'$.skill') skill,
    sum(json_extract(j.value,'$.squad')) squads,sum(json_extract(j.value,'$.deployed')) deployed,
    sum(json_extract(j.value,'$.deployments')) deployments,sum(json_extract(j.value,'$.activations')) activations,
    sum(CASE WHEN json_extract(j.value,'$.squad')=1 AND json_extract(j.value,'$.deployed')=0 THEN 1 ELSE 0 END) benched
    FROM runs r JOIN auto_deploy_summary s ON s.userId=r.userId AND s.namespace=r.namespace AND s.stageId=r.stageId,
    json_each(s.units) j GROUP BY charId,skill`).bind(...replayArgs).all<ReplayRanking>()).results;
  if(paceReplayPhase)await pause();
  metric?.phase('d1.clears');
  const knownStages=JSON.stringify([...new Set(stages.map(s=>s.id))]);
  const charNames=new Map(operators.flatMap(op=>op.charIds.map(id=>[id,op.name] as const)));
  // Lifetime counters are monotonic, unlike the current archived squad. Take the
  // largest counter for duplicate uploads; never attribute historical farming to it.
  const counters=`WITH eligible AS (SELECT d.namespace,d.stageId,json_extract(d.fingerprint,'$[2]') clears
    FROM auto_deploy d JOIN community_account a ON a.userId=d.userId
    WHERE a.stats=1 AND json_valid(d.fingerprint) AND d.stageId IN (SELECT value FROM json_each(?))${server==='all'?'':' AND substr(d.namespace,1,2)=?'}${stage?' AND d.stageId=?':''}),
    counters AS (SELECT namespace,stageId,max(CASE WHEN typeof(clears)='integer' AND clears>=0 THEN clears END) clears FROM eligible GROUP BY namespace,stageId)`;
  const counterArgs=[knownStages,...replayArgs];
  const clearSample=await db.prepare(`${counters} SELECT count(DISTINCT CASE WHEN clears IS NOT NULL THEN namespace END) contributors,count(clears) records FROM counters`).bind(...counterArgs).first<{contributors:number;records:number}>();
  const stageClears=(clearSample?.contributors??0)<COMMUNITY_MIN_SAMPLE?null:(await db.prepare(`${counters} SELECT stageId,sum(clears) clears FROM counters WHERE clears IS NOT NULL GROUP BY stageId`).bind(...counterArgs).all<{stageId:string;clears:number}>()).results;
  const successful=`${eligible}, successful AS (SELECT r.* FROM runs r JOIN auto_deploy d INDEXED BY auto_deploy_community_counters ON d.userId=r.userId AND d.namespace=r.namespace AND d.stageId=r.stageId
    WHERE r.stageId IN (SELECT value FROM json_each(?)) AND CASE WHEN json_valid(d.fingerprint) THEN
    ((typeof(json_extract(d.fingerprint,'$[2]'))='integer' AND json_extract(d.fingerprint,'$[2]')>0) OR (typeof(json_extract(d.fingerprint,'$[4]'))='integer' AND json_extract(d.fingerprint,'$[4]')>=2)) ELSE 0 END)`;
  const stageArgs=[...replayArgs,knownStages];
  const clearedStages=(await db.prepare(`${successful} SELECT count(DISTINCT stageId) n FROM successful`).bind(...stageArgs).first<{n:number}>())?.n??0;
  // Union deployments per public stage before resolving names. Looking up the
  // entire name catalogue for every replay unit exceeds production D1 CPU limits.
  // These rows contain no account identities or individual squads.
  if(paceReplayPhase)await pause();
  metric?.phase('d1.deployments');
  const stageUnits=!hasReplaySample?null:(await db.prepare(`${successful}
    SELECT r.stageId,json_group_array(DISTINCT json_extract(j.value,'$.charId')) charIds
    FROM successful r JOIN auto_deploy_summary s ON s.userId=r.userId AND s.namespace=r.namespace AND s.stageId=r.stageId,
    json_each(s.units) j WHERE json_extract(j.value,'$.deployed')=1 GROUP BY r.stageId`)
    .bind(...stageArgs).all<{stageId:string;charIds:string}>()).results;
  const coverageCounts=new Map<string,number>();
  for(const row of stageUnits??[]){
    const names=new Set((JSON.parse(row.charIds) as string[]).flatMap(id=>{const name=charNames.get(id);return name?[name]:[];}));
    for(const name of names)coverageCounts.set(name,(coverageCounts.get(name)??0)+1);
  }
  const stageCoverage=stageUnits===null?null:[...coverageCounts].map(([operator,stages])=>({operator,stages}));
  return {clearContributors:clearSample?.contributors??0,clearRecords:clearSample?.records??0,clearedStages,stageClears:stageClears?.flatMap(row=>{const stage=stages.find(s=>s.id===row.stageId);return stage?[{...row,slug:stage.slug,code:stage.code??stage.slug,name:stage.name??stage.code??stage.slug,image:stage.image}]:[];})??null,stageCoverage,...roster,replayContributors:coverage?.contributors??0,replays:coverage?.replays??0,battles};
}
