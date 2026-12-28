import { ContentImg } from '@/components/content/ContentImage';
import { useEffect,useMemo,useState,type CSSProperties,type ReactNode } from 'react';
import Link from 'next/link';
import CatalogueLink from '@/components/ui/CatalogueLink';
import PageMeta from '@/components/layout/PageMeta';
import { matchesSearch } from '@/lib/search/searchNormalize';
import PageHeader from '@/components/ui/PageHeader';
import StyledSelect from '@/components/ui/StyledSelect';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import InfoPopover from '@/components/ui/InfoPopover';
import FilterSheet, { INLINE_RESET } from '@/components/ui/FilterSheet';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import LocalTime from '@/components/ui/LocalTime';
import ImportDialog from '@/components/account/ImportDialog';
import RankingPodium from '@/components/community/RankingPodium';
import { statisticsMetrics,statisticsRankingRows,selectStatisticsRankings,formatRankingValue,displayStatisticsMetric,metricText,rankingDetail,type StatisticsOperator,type StatisticsMetric,type RankingRow } from '@/components/community/statisticsModel';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { COMMUNITY_MIN_SAMPLE } from '@/lib/community/model';
import type { CommunityRankings } from '@/lib/community/rankings';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { encodeStatisticsProps, restoreStatisticsProps } from '@/lib/community/statisticsPageData';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import { CountUp, StatisticsHero, useStaggerReveal } from '@/components/community/StatisticsScene';
import styles from '@/components/community/StatisticsRankings.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { withNodes } from '@/lib/i18n/messageNodes';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { COMMUNITY_TEXT } from '@/components/community/strings';
import { useNoticeText, type Notice } from '@/components/community/notice';

/** A ranking row's words: its name (an operator's in the reader's language), what follows it (a
 *  stage's name or the skill it counts) and the line under its number. */
function useRowText(){
  const text=useSiteText(COMMUNITY_TEXT),names=useOfficialRecordNames();
  return {
    name:(row:RankingRow)=>row.operator?names.operatorName(row.entity.name):row.entity.name,
    suffix:(row:RankingRow)=>row.skill!==undefined?text('detail.skill',{number:row.skill+1}):row.suffix,
    detail:(row:RankingRow)=>{if(!row.detail)return '';const {key,params}=rankingDetail(row.detail);return text(key,params);},
  };
}

interface Props {operators:StatisticsOperator[]}
const defaults={q:'',metric:'',section:'roster',mode:'absolute',order:'desc',class:'',rarity:'',server:'all',stage:''};
export default function CommunityStatistics({operators}:Props){
  const [filters,set]=useQueryRecord(defaults),[data,setData]=useState<CommunityRankings|null>(null),[error,setError]=useState<Notice<keyof typeof COMMUNITY_TEXT.messages>|null>(null),[retry,setRetry]=useState(0);
  const text=useSiteText(COMMUNITY_TEXT),say=useNoticeText(COMMUNITY_TEXT),rowText=useRowText();
  const hold=useSwitchHold('community-rankings');
  const relative=filters.mode==='relative'||['unraised-rate','bench-rate'].includes(filters.metric);
  const metrics=useMemo(()=>statisticsMetrics.map(metric=>displayStatisticsMetric(metric,relative)),[relative]);
  const metricId=filters.metric==='unraised-rate'?'unraised':['least','bench-rate'].includes(filters.metric)?'benched':filters.metric;
  const selected=metrics.find(m=>m.value===metricId),battle=selected?.battle??filters.section==='battles';
  const stage=battle?filters.stage:'';
  useEffect(()=>{
    const controller=new AbortController();setData(null);setError(null);
    const query=new URLSearchParams({server:filters.server});if(stage)query.set('stage',stage);
    void fetch(`/api/community/rankings?${query}`,{cache:'no-store',signal:controller.signal}).then(async r=>{const v=await r.json();if(!r.ok)throw Error(v.error);if(!controller.signal.aborted)setData(v);}).catch(e=>{if(!controller.signal.aborted)setError(e.message?{text:e.message}:null);});
    return()=>controller.abort();
  },[filters.server,stage,retry]);
  const rankingRows=useMemo(()=>statisticsRankingRows(operators,data,relative),[operators,data,relative]);
  const rankings=useMemo(()=>selectStatisticsRankings(rankingRows,{class:filters.class,rarity:filters.rarity,order:filters.order}),[rankingRows,filters.class,filters.rarity,filters.order]);
  const section=battle?'battles':'roster',leadMetric=metrics.find(m=>m.battle===battle)!,lead=(rankings.get(leadMetric.value)??[])[0];
  const revealRef=useStaggerReveal<HTMLUListElement>(`${section}:${data?'ready':'waiting'}`);
  const reset=()=>{hold.capture();set({class:'',rarity:'',server:'all',stage:''});};
  const narrow=(next:Partial<typeof defaults>)=>{hold.capture();set(next);};
  const filterControls=<>
    {selected?.value!=='clears'&&<><StyledSelect label={text('statistics.class')} value={filters.class} onChange={value=>narrow({class:value})} options={[{value:'',label:text('statistics.allClasses')},...Array.from(new Set(operators.map(op=>op.className))).filter(Boolean).sort().map(v=>({value:v,label:v}))]}/>
    <StyledSelect label={text('statistics.rarity')} value={filters.rarity} onChange={rarity=>narrow({rarity})} options={[{value:'',label:text('statistics.allRarities')},...[6,5,4,3,2,1].map(v=>({value:String(v),label:`${v}★`}))]}/>
    </>}<StyledSelect label={text('statistics.region')} value={filters.server} onChange={server=>narrow({server})} options={[{value:'all',label:text('statistics.allRegions')},...(['en','jp','kr'] as const).map(value=>({value,label:text(`statistics.region.${value}`)}))]}/>
    <button type="button" className={`ghost ${INLINE_RESET}`} onClick={reset}>{text('statistics.reset')}</button>
  </>;
  const tools=<div className={styles.rankingControls}>
    <div className={styles.filters}><FilterSheet controlsClassName={styles.filters} hold={hold} onReset={reset} active={(selected?.value==='clears'?['server']:['class','rarity','server']).filter(k=>filters[k as 'class'|'rarity'|'server']!==defaults[k as 'class'|'rarity'|'server']).map(key=>({key,label:key==='rarity'?`${filters.rarity}★`:filters[key as 'class'|'server'],remove:()=>narrow({[key]:defaults[key as 'class'|'rarity'|'server']})}))} controls={filterControls}/></div>
    <SegmentedControl label={text('statistics.order')} value={filters.order==='asc'?'asc':'desc'} onChange={order=>{hold.capture();set({order});}} options={[{value:'desc',ariaLabel:text('statistics.descending'),title:text('statistics.descending'),label:<><span className={styles.orderArrow} aria-hidden="true">↓</span><span className={styles.orderLabel}>{text('statistics.descending')}</span></>},{value:'asc',ariaLabel:text('statistics.ascending'),title:text('statistics.ascending'),label:<><span className={styles.orderArrow} aria-hidden="true">↑</span><span className={styles.orderLabel}>{text('statistics.ascending')}</span></>}]}/>
    <SegmentedControl label={text('statistics.mode')} value={relative?'relative':'absolute'} onChange={mode=>{hold.capture();set({mode,metric:selected?.value??filters.metric});}} options={[{value:'absolute',label:text('statistics.absolute')},{value:'relative',label:text('statistics.relative')}]}/>
  </div>;
  const sample=<span className="hint">{data?selected?.value==='clears'?text('statistics.sample.clears',{contributors:(data.clearContributors??0).toLocaleString('en-US'),counters:(data.clearRecords??0).toLocaleString('en-US')}):battle?text('statistics.sample.battles',{contributors:data.replayContributors.toLocaleString('en-US'),runs:data.replays.toLocaleString('en-US')}):text('statistics.sample.roster',{contributors:data.contributors.toLocaleString('en-US')}):error?null:text('statistics.sample.loading')}{data?.source==='production-snapshot'?text('statistics.sample.productionSnapshot'):''}{data?.source==='daily-snapshot'&&data.capturedAt&&<>{withNodes(params=>text('statistics.sample.updated',params),{time:<LocalTime iso={data.capturedAt} precision="minute"/>})}</>}</span>;
  const unavailable=error?<p className="notice notice-danger notice-action" role="status"><span>{say(error)}</span><button className="ghost btn-sm" onClick={()=>setRetry(v=>v+1)}>{text('statistics.retry')}</button></p>:!data?<p role="status">{text('statistics.loading')}</p>:(selected?.value==='clears'?data.stageClears:selected?.value==='stage-coverage'?data.stageCoverage:battle?data.battles:data.roster)==null?<p className="notice" role="status">{text(battle?filters.stage?'statistics.waiting.battleStage':'statistics.waiting.battleRegion':'statistics.waiting.roster',{count:COMMUNITY_MIN_SAMPLE})}</p>:null;
  return <>
    <PageMeta title={text('statistics.metaTitle')} description={text('statistics.metaDescription')} path="/community/statistics"/>
    <PageHeader eyebrow={text('statistics.eyebrow')} slim title={text('statistics.title')} sub={text('statistics.sub')} stickyActions actions={<div className={styles.pageControls}>
      <Tabs label={text('statistics.categories')} id="community-statistics-kind" value={battle?'battles':'roster'} onChange={section=>{hold.capture();set({section,metric:'',q:''});}} options={[{value:'roster',label:text('statistics.roster')},{value:'battles',label:text('statistics.battles')}]}/>
      {tools}
    </div>}/>
    <main>
      <div className={styles.sample}>{sample}<InfoPopover label={text('statistics.howLabel')}>
        {data?.source==='production-snapshot'&&data.capturedAt?<p>{withNodes(params=>text('statistics.how.production',params),{time:<LocalTime iso={data.capturedAt} precision="minute"/>})}</p>:data?.source==='daily-snapshot'?<p>{text('statistics.how.daily')}</p>:<p>{text('statistics.how.current')}</p>}
        {!battle&&<p>{text('stats.how.operator')}</p>}
        <p>{text('statistics.how.optIn')}</p>
        <p>{text('statistics.how.skills')}</p>
        <p>{text('statistics.how.modes')}</p>
        <p>{text('statistics.how.sample',{count:COMMUNITY_MIN_SAMPLE})}</p>
      </InfoPopover></div>
      {battle&&<p className="hint">{text('statistics.autoDeployOnly')}</p>}
      <StatisticsHero data={data} battle={battle} rankings={rankings} lead={lead} leadLabel={text(metricText(leadMetric).label)}/>
      <section {...tabPanelProps('community-statistics-kind',battle?'battles':'roster')} ref={hold.ref} style={hold.style}>
        {unavailable??<ul ref={revealRef} data-stats-section={section} className={`directory-grid ${styles.cards}`} aria-label={text('statistics.rankings')}>{metrics.filter(m=>m.battle===battle).map(metric=>{const top=(rankings.get(metric.value)??[])[0];return <li key={metric.value} data-stats-reveal>
          <button type="button" className={`btn-bare directory-card lift ${styles.rankingCard}`} aria-haspopup="dialog" aria-label={text(metricText(metric).label)} onClick={()=>set({metric:metric.value,section:battle?'battles':'roster',mode:relative?'relative':'absolute',q:''})}>
            {top?.entity.art&&<span className={styles.cardArt} aria-hidden="true" data-stats-art><ResponsiveSkinArtwork key={top.entity.name} src={top.entity.art} alt="" sizes="240px" className={styles.cardImage}/></span>}
            <span className={`entity-title entity-title-sm entity-title-name ${styles.cardTitle}`}>{text(metricText(metric).label)}</span>
            <span className={styles.cardUnit}>{text(metricText(metric).unit)}</span>
            {(rankings.get(metric.value)??[]).length?<span className={styles.preview}>{(rankings.get(metric.value)??[]).slice(0,3).map(row=><span className={styles.previewRow} key={row.key}>
              <span className={styles.previewRank}>{row.rank}</span><span className={styles.previewIcons}>{row.entity.icon&&<ContentImg src={row.entity.icon} alt="" width={40} height={40}/>} {row.entity.skillIcon&&<ContentImg className={styles.skillIcon} src={row.entity.skillIcon} alt="" width={28} height={28}/>}</span><span className={styles.previewName}>{rowText.name(row)}{row.suffix&&<small>{rowText.suffix(row)}</small>}</span><strong className={styles.number}>{metric.relative?formatRankingValue(row.value,metric):<CountUp value={row.value} format={v=>formatRankingValue(v,metric)}/>}</strong>
            </span>)}</span>:<span className={styles.cardEmpty}>{metric.value==='clears'?text('statistics.noStages'):text('statistics.noOperators')}</span>}
            <span className={styles.cardFooter}>{text('statistics.viewRanking')} <span aria-hidden="true">↗</span></span>
          </button>
        </li>;})}</ul>}
      </section>
      <section className="op-section"><Link prefetch={false} className="ghost btn-sm" href="?settings=community">{text('statistics.manage')}</Link></section>
    </main>
    {selected&&<StatisticsLeaderboard key={selected.value} metric={selected} rows={rankings.get(selected.value)??[]} query={filters.q} onQuery={q=>set({q})} onClose={()=>set({metric:'',section:battle?'battles':'roster',mode:relative?'relative':'absolute',q:''})} controls={tools} sample={sample} unavailable={unavailable}/>}
  </>;
}
function StatisticsLeaderboard({metric,rows,query,onQuery,onClose,controls,sample,unavailable}:{metric:StatisticsMetric;rows:RankingRow[];query:string;onQuery:(value:string)=>void;onClose:()=>void;controls:ReactNode;sample:ReactNode;unavailable:ReactNode}){
  const [shown,setShown]=useState(30);
  const text=useSiteText(COMMUNITY_TEXT),rowText=useRowText(),words=metricText(metric);
  useEffect(()=>setShown(30),[rows,query]);
  const isStage=metric.value==='clears';
  const matching=rows.filter(row=>matchesSearch(`${row.entity.name} ${row.suffix}`,query)),podium=!query.trim(),listed=podium?matching.slice(3):matching;
  // Each row's bar compares its current count or percentage with the longest in the list.
  const longest=Math.max(0,...matching.map(row=>row.value));
  return <ImportDialog title={text(words.label)} className={styles.rankingDialog} onClose={onClose} actions={<button className="ghost btn-sm" onClick={onClose}>{text('statistics.back')}</button>}>
    <p className={styles.description}>{text(words.description)}</p>
    <div className={styles.dialogControls}><SearchInput label={text(isStage?'statistics.searchStages':'statistics.searchOperators')} placeholder={text(isStage?'statistics.searchStagesPlaceholder':'statistics.searchOperatorsPlaceholder')} value={query} onChange={onQuery}/>{controls}</div>
    <div className={styles.rankingSummary}>{sample}<span className="hint">{text(['activations','m3'].includes(metric.value)?'statistics.countSkills':isStage?'statistics.countStages':'statistics.countOperators',{count:matching.length.toLocaleString('en-US')})}</span></div>
    {unavailable??(matching.length===0?<p className="notice" role="status">{text(isStage?'statistics.noStages':'statistics.noOperators')}</p>:<>
      {podium&&<div data-stats-podium><RankingPodium entries={matching.slice(0,3).map(row=>({id:row.key,rank:row.rank,name:rowText.name(row),operator:row.suffix?rowText.suffix(row):undefined,skillIcon:row.entity.skillIcon,image:row.entity.art??row.entity.icon,value:formatRankingValue(row.value,metric),unit:text(words.unit),detail:rowText.detail(row),href:row.entity.href}))}/></div>}
      {listed.length>0&&<table className={styles.rankingTable} aria-label={text('statistics.table',{metric:text(words.label)})}><thead><tr><th scope="col">#</th><th scope="col">{isStage?text('statistics.stage'):text('statistics.operator')}</th><th scope="col">{text(words.unit)}</th></tr></thead><tbody>{listed.slice(0,shown).map((row,i)=><tr key={row.key}><td>{row.rank}</td><td><div className={styles.operator} data-skill={!!row.entity.skillIcon}><span className={styles.operatorIcons}>{row.entity.icon&&<ContentImg src={row.entity.icon} alt="" width={44} height={44}/>} {row.entity.skillIcon&&<ContentImg className={styles.skillIcon} src={row.entity.skillIcon} alt="" width={32} height={32}/>}</span><span className={`reading-copy ${styles.operatorName}`}><CatalogueLink href={row.entity.href}>{rowText.name(row)}</CatalogueLink>{row.suffix&&<small>{rowText.suffix(row)}</small>}{row.entity.subtitle&&<small>{row.entity.subtitle}</small>}</span><span className={styles.bar} data-stats-bar aria-hidden="true" style={{'--stats-w':longest?row.value/longest:0,'--stats-i':i%10,'--stats-bar':`var(--rarity-${row.operator?.rarity||1})`} as CSSProperties}/></div></td><td><strong className={styles.number}>{formatRankingValue(row.value,metric)}</strong>{row.detail&&<small>{rowText.detail(row)}</small>}</td></tr>)}</tbody></table>}
      <LoadOnScroll shown={Math.min(shown,listed.length)} total={listed.length} onMore={()=>setShown(n=>n+30)}/>
    </>)}
  </ImportDialog>;
}
function rankingOperator({name,charIds,rarity,className,icon,skills,skillIcons,art}:StatisticsOperator):StatisticsOperator{
  return {
    name,charIds,rarity,className,icon,skills,
    ...(skillIcons!==undefined?{skillIcons}:{}),...(art!==undefined?{art}:{}),
  };
}

CommunityStatistics.restorePageProps = restoreStatisticsProps;

export const getStaticProps = withPageTransport(withContentPage<Props>('/community/statistics',async()=>{
  const {communityOperators}=await import('@/lib/community/catalogues');
  // The rankings API reads release dates from the published catalogue. Keep
  // them in the content release and project only display fields in finalize.
  return {props:{operators:(await communityOperators()).map(op=>({...rankingOperator(op),ownershipSince:op.ownershipSince}))}};
},{
  bundledWhenUnpublished:true,
  finalize:async props=>({...props,operators:props.operators.map(rankingOperator)}),
}), encodeStatisticsProps);
