import type {D1Database} from '@cloudflare/workers-types';
import {BANNER_INTENT,PULL_POLL_ID,type PullPollResults,type PollBannerResult,type PollOperatorResult} from './pull-poll';

// Look up ownership once per answered banner, before expanding its operator choices.
// Quoted JSON paths preserve punctuation. SQLite's path parser cannot address
// embedded double quotes consistently, so compare those rare keys literally.
const answeredBanners=`WITH banners AS MATERIALIZED (
  SELECT j.key id,j.value choices,CASE
    WHEN b.ownedOperators='{}' THEN NULL
    WHEN instr(j.key,'"') THEN (SELECT h.value FROM json_each(b.ownedOperators) h WHERE h.key=j.key)
    ELSE json_extract(b.ownedOperators,'$.'||json_quote(j.key)) END ownership
  FROM pull_poll_ballot b,json_each(b.choices) j WHERE b.poll=?
)`;

/** Public projections contain totals only; no voter identity or individual ballot leaves D1. */
export async function pullPollResults(db:D1Database,pollId=PULL_POLL_ID):Promise<PullPollResults>{
  const results=await db.batch([
    db.prepare('SELECT count(*) ballots FROM pull_poll_ballot WHERE poll=?').bind(pollId),
    db.prepare(`${answeredBanners},answers AS MATERIALIZED (
      SELECT id,(SELECT max(CASE WHEN CAST(value AS INTEGER)>0 THEN 2 WHEN CAST(value AS INTEGER)=-1 THEN 1 ELSE 0 END)
        FROM json_each(choices)) intent,
        CASE WHEN json_type(ownership)='array' THEN 1 ELSE coalesce(json_extract(ownership,'$.bannerOwned'),0) END owns
      FROM banners
    ) SELECT id,count(*) answers,sum(intent=2) pull,sum(intent=1) maybe,
      sum(intent=0 AND owns=0) skip,sum(intent=0 AND owns=1) owned
      FROM answers WHERE intent IS NOT NULL GROUP BY id`).bind(pollId),
    db.prepare(`${answeredBanners},answers AS (
      SELECT banners.id banner,o.key name,CAST(o.value AS INTEGER) potential,ownership
      FROM banners,json_each(choices) o WHERE o.key!=?
    ), totals AS (
      SELECT banner,name,count(*) answers,sum(potential>0) want,
      sum(potential=-1) maybe,sum(potential=0) skipped,
      sum(CASE WHEN potential=0 THEN EXISTS(
        SELECT 1 FROM json_each(CASE WHEN json_type(ownership)='array' THEN ownership ELSE json_extract(ownership,'$.operators') END)
        WHERE value=name
      ) ELSE 0 END) owned,
      sum(CASE WHEN potential>0 THEN potential ELSE 0 END) totalPotential,
      sum(potential=1) p1,sum(potential=2) p2,sum(potential=3) p3,sum(potential=4) p4,sum(potential=5) p5,sum(potential=6) p6,sum(potential=6) maxPotential
      FROM answers GROUP BY banner,name
    ) SELECT banner,name,answers,want,maybe,skipped-owned no,owned,totalPotential,p1,p2,p3,p4,p5,p6,maxPotential FROM totals`).bind(pollId,BANNER_INTENT),
  ]);
  const banners=results[1].results as unknown as PollBannerResult[];
  return {
    ballots:Number((results[0].results[0] as {ballots:number}|undefined)?.ballots??0),
    banners:pollId===PULL_POLL_ID?banners:banners.map(({id,answers,pull,maybe,skip})=>({id,answers,pull,maybe,skip})),
    operators:(results[2].results as unknown as (PollOperatorResult&Record<string,number>)[]).map(row=>({...row,potentials:Array.from({length:6},(_,i)=>Number(row[`p${i+1}`]??0))})),
  };
}
