import { operatorHref } from '@/lib/operators/operatorHref';
import type { CommunityRankings } from '@/lib/community/rankings';

export interface StatisticsOperator { name:string; charIds:string[]; rarity:number; className:string; icon:string; skills:number; skillIcons?:(string|null)[]; art?:string|null }
export interface RankingEntity {name:string;icon:string|null;art?:string|null;href:string;subtitle:string;skillIcon?:string|null}
/** What a ranking's number was counted against, for the line under it: worded by `rankingDetail`. */
export type RankingDetail = {kind:'share';count:number;total:number;of:'owners'|'contributors'|'knownBuilds'|'squadAppearances'|'savedRuns'|'recordedActivations'|'distinctStages'|'recordedClears'} | {kind:'owners'|'squadAppearances';count:number};
/** `suffix` is the English after the name (a stage's name, "Skill 2"), kept for the row's key and
 *  its search; `skill` is the skill a row counts, which the page words. */
export interface RankingRow { entity:RankingEntity; operator?:StatisticsOperator; key:string; suffix:string; skill?:number; value:number; count:number; detail:RankingDetail|null; rank:number }
/** Each ranking, by id. Its name, unit and description are messages (components/community/strings.ts
 *  `metric.<id>.*`), worded through `metricText`. */
export const statisticsMetrics = [
  {value:'e2',battle:false},
  {value:'m3',battle:false},
  {value:'m9',battle:false},
  {value:'owned',battle:false},
  {value:'unraised',battle:false},
  {value:'maxed',battle:false},
  {value:'deployed',battle:true},
  {value:'squads',battle:true},
  {value:'benched',battle:true},
  {value:'stage-coverage',battle:true},
  {value:'clears',battle:true},
  {value:'activations',battle:true},
] as const;
export type StatisticsMetricId = typeof statisticsMetrics[number]['value'];
export type StatisticsMetric = {value:StatisticsMetricId;battle:boolean;relative?:boolean};
const number=new Intl.NumberFormat('en-US').format;
export const displayStatisticsMetric=(metric:StatisticsMetric,relative:boolean):StatisticsMetric=>({...metric,relative});
/** The messages that name a ranking and say what its number counts, absolute or relative. */
export const metricText=(metric:StatisticsMetric):{label:`metric.${StatisticsMetricId}.label`;unit:`metric.${StatisticsMetricId}.${'unit'|'relativeUnit'}`;description:`metric.${StatisticsMetricId}.${'description'|'relativeDescription'}`}=>({
  label:`metric.${metric.value}.label`,
  unit:`metric.${metric.value}.${metric.relative?'relativeUnit':'unit'}`,
  description:`metric.${metric.value}.${metric.relative?'relativeDescription':'description'}`,
});
/** The message and values for the line under a ranking's number; numbers as the page writes them. */
export const rankingDetail=(detail:RankingDetail):{key:`detail.share.${Extract<RankingDetail,{kind:'share'}>['of']}`|`detail.${Exclude<RankingDetail['kind'],'share'>}`;params:Record<string,string>}=>detail.kind==='share'
  ? {key:`detail.share.${detail.of}`,params:{count:number(detail.count),total:number(detail.total),size:String(detail.total)}}
  : {key:`detail.${detail.kind}`,params:{count:number(detail.count),size:String(detail.count)}};
export const formatRankingValue=(value:number,metric:StatisticsMetric)=>metric.relative?`${(value*100).toFixed(1)}%`:number(value);
type RankingFilters={class:string;rarity:string;relative?:boolean;order?:string};
type UnrankedRow=Omit<RankingRow,'rank'>;

export function statisticsRankings(operators:StatisticsOperator[],data:CommunityRankings|null,filters:RankingFilters):Map<string,RankingRow[]> {
  return selectStatisticsRankings(statisticsRankingRows(operators,data,filters.relative),filters);
}

export function selectStatisticsRankings(rows:Map<string,UnrankedRow[]>,filters:Omit<RankingFilters,'relative'>):Map<string,RankingRow[]> {
  const rarity=filters.rarity?Number(filters.rarity):null;
  const direction=filters.order==='asc'?1:-1;
  return new Map(Array.from(rows,([metric,entries])=>{
    const eligible=entries.filter(({operator})=>!operator||((!filters.class||operator.className===filters.class)&&(rarity===null||operator.rarity===rarity)));
    eligible.sort((a,b)=>direction*(a.value-b.value)||a.entity.name.localeCompare(b.entity.name)||a.key.localeCompare(b.key));
    let rank=1;
    return [metric,eligible.map((row,index)=>{if(index===0||row.value!==eligible[index-1].value)rank=index+1;return {...row,rank};})];
  }));
}

export function statisticsRankingRows(operators:StatisticsOperator[],data:CommunityRankings|null,relative=false):Map<string,UnrankedRow[]> {
  if(!data)return new Map();
  const roster=new Map(data.roster?.map(r=>[r.operator,r]));
  const replays=new Map<string,{squads:number;deployed:number;benched:number;activations:number;skills:Map<number,number>}>();
  for(const r of data.battles??[]){
    const prev=replays.get(r.charId)??{squads:0,deployed:0,benched:0,activations:0,skills:new Map<number,number>()};
    for(const k of ['squads','deployed','benched','activations'] as const)prev[k]+=r[k];
    if(r.skill!==null)prev.skills.set(r.skill,(prev.skills.get(r.skill)??0)+r.activations);
    replays.set(r.charId,prev);
  }
  const complete=operators.map(op=>({op,r:roster.get(op.name),b:op.charIds.reduce((p,id)=>{
    const v=replays.get(id);if(v){for(const k of ['squads','deployed','benched','activations'] as const)p[k]+=v[k];for(const [skill,count] of v.skills)p.skills.set(skill,(p.skills.get(skill)??0)+count);}return p;
  },{squads:0,deployed:0,benched:0,activations:0,skills:new Map<number,number>()})}));
  // The comparison sample stays fixed when class/rarity filters narrow the displayed operators.
  const activationTotal=complete.reduce((sum,{op,b})=>sum+(b.squads?[0,1,2].filter(skill=>skill<op.skills).reduce((n,skill)=>n+(b.skills.get(skill)??0),0):0),0);
  const coverage=new Map(data.stageCoverage?.map(row=>[row.operator,row.stages]));
  return new Map(statisticsMetrics.map((metric):[string,UnrankedRow[]]=>{
    if(metric.value==='clears'){
      const total=(data.stageClears??[]).reduce((sum,row)=>sum+row.clears,0);
      return [metric.value,(data.stageClears??[]).flatMap(stage=>relative&&!total?[]:[{entity:{name:stage.code,icon:stage.image?`/stages-images/${encodeURIComponent(stage.image)}`:null,href:`/stages/browse?s=${encodeURIComponent(stage.slug)}`,subtitle:''},key:stage.stageId,suffix:stage.name,count:stage.clears,value:relative?stage.clears/total:stage.clears,detail:relative?{kind:'share',count:stage.clears,total,of:'recordedClears'}:null}])];
    }
    const rows=complete.flatMap(({op,r,b}):UnrankedRow[]=>{
      if(['e2','unraised','maxed'].includes(metric.value)&&op.name!=='Amiya'&&op.charIds.some(id=>['char_1001_amiya2','char_1037_amiya3'].includes(id)))return [];
      if(metric.value==='owned'&&op.rarity!==6)return [];
      if(metric.value==='m9'&&op.skills!==3||metric.value==='e2'&&op.rarity<4||metric.value==='maxed'&&op.rarity!==6)return [];
      type Of=Extract<RankingDetail,{kind:'share'}>['of'];
      const make=(count:number,denominator:number,of:Of,detail:RankingDetail|null=null,skill?:number):UnrankedRow[]=>{
        if(relative&&denominator<=0)return [];
        const suffix=skill===undefined?'':`Skill ${skill+1}`;
        return [{operator:op,entity:{name:op.name,icon:op.icon,art:op.art,href:operatorHref(op.name,'community'),subtitle:`${op.className} · ${op.rarity}★`,...(skill===undefined?{}:{skillIcon:op.skillIcons?.[skill]??null})},key:suffix?`${op.name}:${suffix}`:op.name,suffix,...(skill===undefined?{}:{skill}),count,value:relative?count/denominator:count,detail:relative?{kind:'share',count,total:denominator,of}:detail}];
      };
      if(metric.value==='stage-coverage')return data.stageCoverage!=null&&b.squads?make(coverage.get(op.name)??0,data.clearedStages??0,'distinctStages'):[];
      if(metric.battle){
        if(!b.squads)return [];
        if(metric.value==='activations')return [0,1,2].filter(skill=>skill<op.skills).flatMap(skill=>make(b.skills.get(skill)??0,activationTotal,'recordedActivations',null,skill));
        return make(b[metric.value as 'squads'|'deployed'|'benched'],metric.value==='squads'?data.replays:b.squads,metric.value==='squads'?'savedRuns':'squadAppearances',{kind:'squadAppearances',count:b.squads});
      }
      // No eligible imports means no ranking. With imports but no owners, only
      // ownership has a meaningful zero. Replay rankings above are independent.
      if(!r||r.contributors===0||(!r.owned&&metric.value!=='owned'))return [];
      if(metric.value==='m3'){
        const counts=r.m3;
        if(op.rarity<4||!counts)return [];
        return counts.slice(0,Math.min(3,op.skills)).flatMap((count,skill)=>count==null?[]:make(count,r.owned,'owners',{kind:'owners',count:r.owned},skill));
      }
      const denominator=metric.value==='owned'?(r.contributors??data.contributors):metric.value==='unraised'?r.builds:r.owned;
      const of=metric.value==='owned'?'contributors':metric.value==='unraised'?'knownBuilds':'owners';
      return make(r[metric.value as 'e2'|'m9'|'owned'|'unraised'|'maxed'],denominator,of,{kind:'owners',count:r.owned});
    });
    return [metric.value,rows];
  }));
}
