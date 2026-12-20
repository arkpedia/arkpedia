import type { D1Database } from '@cloudflare/workers-types';
import type { ApiMetrics } from '@/lib/server/apiMetrics';
import { communityRankings, readCommunityRoster, type CommunityRankings, type CommunityRosterRankings } from './rankings';
import {sharedRankingResult,sharedRosterResult,type RankingBucket} from './sharedRankingsCache';

export const STAGE_CACHE_MS=300_000;
interface Entry { stamp:string; expires:number; result:Promise<CommunityRankings> }
const caches=new WeakMap<D1Database,Map<string,Entry>>();

export async function rankingConsentStamp(db:D1Database):Promise<string>{
  const row=await db.prepare('SELECT revision FROM community_statistics_epoch WHERE id=1').first<{revision:number}>();
  if(!row||!Number.isSafeInteger(row.revision))throw Error('Community statistics consent state is unavailable.');
  return String(row.revision);
}

/** One cheap consent-epoch read per visit, never an account/replay scan on a warm
 * daily snapshot. Routine imports do not invalidate it; withdrawals/deletions do. */
export async function cachedCommunityRankings(db:D1Database,server:string,stage:string,bucket?:RankingBucket,options:{forceRefresh?:boolean;background?:(work:Promise<unknown>)=>void;includeRosterProgress?:boolean;metric?:ApiMetrics}={}):Promise<CommunityRankings|CommunityRosterRankings>{
  const {metric}=options;
  metric?.phase('d1.consent');
  const stamp=await rankingConsentStamp(db);
  const verifyConsent=async()=>{
    if(await rankingConsentStamp(db)!==stamp)throw Object.assign(new Error('Community statistics consent changed during refresh.'),{code:'COMMUNITY_CONSENT_CHANGED'});
  };
  const key=JSON.stringify([server,stage]);
  // Four bounded region cohorts use the shared cache. Individual-stage reads
  // are small and do not create an unbounded set of persistent objects.
  if(bucket&&!stage){
    const slot=encodeURIComponent(key);
    if(options.includeRosterProgress&&!options.forceRefresh){
      return sharedRosterResult(bucket,slot,stamp,trace=>readCommunityRoster(db,server,undefined,trace),{...options,verifyConsent});
    }
    return sharedRankingResult(bucket,slot,stamp,async trace=>{
      const result=await communityRankings(db,server,stage,{paceBulkReads:options.forceRefresh,metric:trace});
      return {...result,source:'daily-snapshot',capturedAt:new Date().toISOString()};
    },{...options,verifyConsent});
  }
  let cache=caches.get(db);if(!cache){cache=new Map();caches.set(db,cache);}
  const now=Date.now(),entry=cache.get(key);
  if(entry?.stamp===stamp&&entry.expires>now){if(metric)metric.outcome='hit';return entry.result;}
  if(metric){metric.outcome='miss';metric.reason=!entry?'empty':entry.stamp!==stamp?'consent':'expired';}
  const result=communityRankings(db,server,stage,{metric}).then(async value=>{metric?.phase('d1.consent');await verifyConsent();return value;});
  const next={stamp,expires:now+STAGE_CACHE_MS,result};
  if(cache.size>=64)cache.delete(cache.keys().next().value!);
  cache.set(key,next);
  try{return await next.result;}
  catch(error){if(cache.get(key)===next)cache.delete(key);throw error;}
}
