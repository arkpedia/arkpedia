import type {D1Database} from '@cloudflare/workers-types';
import {BANNER_INTENT,PULL_POLL_ID,type PullPollResults,type PollBannerResult,type PollOperatorResult} from './pull-poll';

/** Public projections contain totals only; no voter identity or individual ballot leaves D1. */
export async function pullPollResults(db:D1Database,pollId=PULL_POLL_ID):Promise<PullPollResults>{
  const results=await db.batch([
    db.prepare('SELECT count(*) ballots FROM pull_poll_ballot WHERE poll=?').bind(pollId),
    db.prepare(`WITH answers AS (
      SELECT b.voter,j.key id,sum(CAST(o.value AS INTEGER)>0) wants,sum(CAST(o.value AS INTEGER)=-1) nice,
        max(CASE WHEN h.type='array' THEN 1 ELSE coalesce(json_extract(h.value,'$.bannerOwned'),0) END) owns
      FROM pull_poll_ballot b,json_each(b.choices) j JOIN json_each(j.value) o
      LEFT JOIN json_each(b.ownedOperators) h ON h.key=j.key
      WHERE b.poll=? GROUP BY b.voter,j.key
    ) SELECT id,count(*) answers,sum(wants>0) pull,sum(wants=0 AND nice>0) maybe,
      sum(wants=0 AND nice=0 AND owns=0) skip,sum(wants=0 AND nice=0 AND owns=1) owned FROM answers GROUP BY id`).bind(pollId),
    db.prepare(`WITH answers AS (
      SELECT j.key banner,o.key name,CAST(o.value AS INTEGER) potential,
        EXISTS(SELECT 1 FROM json_each(CASE WHEN h.type='array' THEN h.value ELSE json_extract(h.value,'$.operators') END) owned WHERE owned.value=o.key) owns
      FROM pull_poll_ballot b,json_each(b.choices) j JOIN json_each(j.value) o
      LEFT JOIN json_each(b.ownedOperators) h ON h.key=j.key
      WHERE b.poll=? AND o.key!=?
    ) SELECT banner,name,count(*) answers,sum(potential>0) want,
      sum(potential=-1) maybe,sum(potential=0 AND owns=0) no,sum(potential=0 AND owns=1) owned,
      sum(CASE WHEN potential>0 THEN potential ELSE 0 END) totalPotential,
      sum(potential=1) p1,sum(potential=2) p2,sum(potential=3) p3,sum(potential=4) p4,sum(potential=5) p5,sum(potential=6) p6,sum(potential=6) maxPotential
      FROM answers GROUP BY banner,name`).bind(pollId,BANNER_INTENT),
  ]);
  const banners=results[1].results as unknown as PollBannerResult[];
  return {
    ballots:Number((results[0].results[0] as {ballots:number}|undefined)?.ballots??0),
    banners:pollId===PULL_POLL_ID?banners:banners.map(({id,answers,pull,maybe,skip})=>({id,answers,pull,maybe,skip})),
    operators:(results[2].results as unknown as (PollOperatorResult&Record<string,number>)[]).map(row=>({...row,potentials:Array.from({length:6},(_,i)=>Number(row[`p${i+1}`]??0))})),
  };
}
