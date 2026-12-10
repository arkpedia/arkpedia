import {useEffect,useMemo,useRef,useState} from 'react';
import type {PollSkin} from '@/lib/polls/skin-poll';
import type {SavedSkinRating,SkinRatingResult} from '@/lib/polls/skin-ratings';
import type {PollResultsError} from '@/lib/polls/usePollResults';
import {skinRatingRows,personalRatingRows,SKIN_RATING_PRIOR,type SkinRatingRow} from '@/lib/polls/skin-rating-statistics';
import {matchesSearch} from '@/lib/search/searchNormalize';
import {ContentImg} from '@/components/content/ContentImage';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { POLLS_TEXT } from './strings';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import SkinZoomOverlay from '@/components/skins/SkinZoomOverlay';
import ImportDialog from '@/components/account/ImportDialog';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import InfoPopover from '@/components/ui/InfoPopover';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import ScrollRow from '@/components/ui/ScrollRow';
import PowerBoxPlot from '@/components/survey/PowerBoxPlot';
import RankingPodium from './RankingPodium';
import rankingStyles from './Statistics.module.css';
import galleryStyles from './SkinRatings.module.css';
import styles from './SkinRatingResults.module.css';

export interface ResultFilters {group:string;display:string;resultsQ:string;sort:string;order:string;detail:string;weighted:string;tierSize:string}
interface Props {ownRatings:ReadonlyMap<string,SavedSkinRating>|null;skins:PollSkin[];result:SkinRatingResult|null;error:PollResultsError|null;onRetry:()=>void;filters:ResultFilters;onChange:(patch:Partial<ResultFilters>)=>void}
const scale={min:1,max:10,step:1};
const number=(value:number)=>value.toLocaleString('en-US',{maximumFractionDigits:2});
function useChartWidth(enabled=true){
  const ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(560);
  useEffect(()=>{if(!enabled)return;const element=ref.current;if(!element)return;const measure=()=>setWidth(Math.max(1,Math.round(element.clientWidth)));measure();const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();},[enabled]);
  return {ref,width};
}
function Plot({row,large=false}:{row:SkinRatingRow;large?:boolean}){
  const chart=useChartWidth(large),text=useSiteText(POLLS_TEXT);
  return <div ref={chart.ref}>{!row.stats?<span className="hint">{text('skins.noDistribution')}</span>:<PowerBoxPlot row={{...row.stats,operator_name:row.name,mode:row.stats.modes[0]}} scale={scale} width={large?chart.width:150} height={large?96:40} showGridlines={large} showScaleEnds={!large}/>}</div>;
}
function RatingDistribution({row,name}:{row:SkinRatingRow;name:string}){
  const chart=useChartWidth(),text=useSiteText(POLLS_TEXT),histogram=row.histogram!,largest=Math.max(...histogram,1),width=chart.width,height=176,baseline=150,column=(width-12)/10;
  return <div ref={chart.ref}><svg className={styles.histogram} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={text('skins.histogram',{name})}>
    {histogram.map((count,i)=>{const x=6+i*column+column*.15,barWidth=column*.7,barHeight=count/largest*116;return <g key={i}><title>{text('skins.histogramBar',{score:i+1,count,percent:number(count/row.ratings*100)})}</title><rect x={x} y={baseline-barHeight} width={barWidth} height={barHeight} fill="var(--teal)"/><text x={x+barWidth/2} y={baseline-barHeight-6} textAnchor="middle" fill="var(--text-dim)">{count>=1000?Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1}).format(count):count}</text><text x={x+barWidth/2} y={170} textAnchor="middle" fill="var(--text-dim)">{i+1}</text></g>;})}
  </svg></div>;
}
// `id` names a column (and words it, POLLS_TEXT `skins.column.*`); `key` is the sort it sets, if any.
const statisticColumns=[{id:'median',key:'median'},{id:'middle',key:''},{id:'spread',key:'spread'},{id:'distribution',key:''},{id:'ratings',key:'ratings'}] as const;
type StatisticColumn={id:'weighted'|'average'|'yours'|(typeof statisticColumns)[number]['id'];key:string};
export default function SkinRatingResults({ownRatings,skins,result,error,onRetry,filters,onChange}:Props){
  const [shown,setShown]=useState(30),[viewing,setViewing]=useState<PollSkin|null>(null),group=filters.group==='operators'?'operators':'skins',display=['tierlist','detailed'].includes(filters.display)?filters.display:'podium';
  const officialNames=useOfficialRecordNames(),text=useSiteText(POLLS_TEXT);
  /* A row is an outfit or an operator: its official name in the reader's language. */
  const shownName=(row:SkinRatingRow)=>group==='skins'?officialNames.outfitName({name:row.name,model:row.operator}):officialNames.operatorName(row.name);
  const compact=filters.tierSize==='compact';
  const tierImageSizes=compact?'(max-width: 720px) 72px, 88px':'(max-width: 720px) 45vw, 240px';
  const weighted=filters.weighted!=='off',activeSort=!weighted&&filters.sort==='score'?'mean':filters.sort;
  const rows=useMemo(()=>skinRatingRows(result?.ranking??[],skins,group,weighted),[result,skins,group,weighted]);
  const personal=useMemo(()=>personalRatingRows(ownRatings??new Map(),skins,group),[ownRatings,skins,group]);
  const primary=(row:SkinRatingRow)=>weighted?row.weightedScore:row.total/row.ratings;
  const sortColumns:StatisticColumn[]=[...(weighted?[{id:'weighted' as const,key:'score'}]:[]),{id:'average',key:'mean'},{id:'yours',key:''},...statisticColumns];
  const yourScore=(row:SkinRatingRow,{labelled=false,comparison=true}={})=>{
    const own=personal.get(row.id),difference=own?own.score-row.total/row.ratings:0;
    const score=own?`${number(own.score)}/10`:'—',skinsCount=group==='operators'&&own?{count:own.ratings}:null;
    const versus=`${difference>0?'+':''}${number(difference)}`;
    return <span className={styles.yourScore}><span>{labelled?text('skins.yourScore',{score}):score}</span>{own&&comparison&&<small className="hint">{Math.abs(difference)<.005?(skinsCount?text('skins.matchesSkins',skinsCount):text('skins.matches')):(skinsCount?text('skins.versusSkins',{difference:versus,...skinsCount}):text('skins.versus',{difference:versus}))}</small>}</span>;
  };
  const matching=rows.filter(row=>matchesSearch(`${row.name} ${row.operator}`,filters.resultsQ));
  const selected=rows.find(row=>row.id===filters.detail),showPodium=!filters.resultsQ.trim(),listStart=showPodium?3:0;
  const change=(patch:Partial<ResultFilters>)=>{setShown(30);onChange(patch);};
  const groups=new Map<string,SkinRatingRow[]>();for(const row of matching.slice(0,shown)){const tier=(Math.round(primary(row)*10)/10).toFixed(1);groups.set(tier,[...(groups.get(tier)??[]),row]);}
  const sortValue=(row:SkinRatingRow)=>filters.sort==='ratings'?row.ratings:filters.sort==='median'?row.stats?.median:filters.sort==='spread'?row.stats?row.stats.q3-row.stats.q1:undefined:filters.sort==='mean'?row.total/row.ratings:primary(row);
  const sorted=[...matching].sort((a,b)=>{const av=sortValue(a),bv=sortValue(b);return av===undefined?bv===undefined?a.rank-b.rank:1:bv===undefined?-1:(filters.order==='asc'?av-bv:bv-av)||a.rank-b.rank;});
  const details=(row:SkinRatingRow)=>onChange({detail:row.id});
  const openArt=(row:SkinRatingRow)=>setViewing(skins.find(skin=>skin.id===row.id)??skins.find(skin=>skin.image===row.image&&skin.operator===row.operator)??null);
  const artwork=(row:SkinRatingRow,size:number)=>row.image&&<button type="button" className={`btn-bare ${styles.rankingArt}`} aria-haspopup="dialog" aria-label={text('skins.viewArt',{name:shownName(row)})} onClick={()=>openArt(row)}><ContentImg src={row.image} width={size} height={size} alt=""/></button>;
  const viewableSkins=useMemo(()=>{const seen=new Set<string>();const list:PollSkin[]=[];for(const row of matching){const s=skins.find(skin=>skin.id===row.id)??skins.find(skin=>skin.image===row.image&&skin.operator===row.operator);if(s?.image&&!seen.has(s.id)){seen.add(s.id);list.push(s);}}return list;},[matching,skins]);
  const viewingIndex=viewing?viewableSkins.findIndex(s=>s.id===viewing.id):-1;
  const canCycleViewing=viewingIndex>=0&&viewableSkins.length>1;
  const viewer=viewing?.image&&<SkinZoomOverlay image={viewing.image} name={officialNames.outfitName({name:viewing.name,model:viewing.operator})} voiceOperator={viewing.operator} dynamic={viewing.dynamic??null} alternate={viewing.alternate??null} onPrev={canCycleViewing?()=>setViewing(viewableSkins[(viewingIndex-1+viewableSkins.length)%viewableSkins.length]):undefined} onNext={canCycleViewing?()=>setViewing(viewableSkins[(viewingIndex+1)%viewableSkins.length]):undefined} positionLabel={canCycleViewing?`${viewingIndex+1} / ${viewableSkins.length}`:undefined} closeLabel={selected?text('skins.backToStats'):text('skins.backToRanking')} onClose={()=>setViewing(null)}/>;
  return <>
    <div inert={!!viewing}>
    <div className={rankingStyles.resultToolbar}>
      <SegmentedControl label={text('skins.resultsBy')} value={group} onChange={group=>change({group,detail:''})} options={[{value:'skins',label:text('skins.skins')},{value:'operators',label:text('skins.operators')}]}/>
      <div className={rankingStyles.sample}><span className="hint">{result?text('skins.sample',{ratings:result.ratings.toLocaleString('en-US'),raters:result.raters,n:result.raters.toLocaleString('en-US')}):text('skins.loading')}</span><InfoPopover label={text('skins.howLabel')}><p>{text('skins.how1')}</p><p>{text('skins.how2',{count:SKIN_RATING_PRIOR})}</p><p>{text('skins.how3')}</p><p>{text('skins.how4')}</p><p>{text('skins.how5')}</p><p>{text('skins.how6')}</p></InfoPopover></div>
    </div>
    <div className={styles.weighting}><label className="check"><input type="checkbox" checked={weighted} onChange={e=>change({weighted:e.target.checked?'on':'off',sort:'score',order:'desc'})}/>{text('skins.weighted')}</label></div>
    <div className={styles.controls}>
      <div className={styles.viewControls}>
        <SegmentedControl label={text('skins.view')} value={display} onChange={display=>change({display})} options={[{value:'podium',label:text('skins.podium')},{value:'tierlist',label:text('skins.tierList')},{value:'detailed',label:text('skins.detailed')}]}/>
        {display==='tierlist'&&<label className="check"><input type="checkbox" checked={compact} onChange={event=>change({tierSize:event.target.checked?'compact':'full'})}/>{text('skins.compact')}</label>}
      </div>
      <SearchInput label={text('skins.search')} placeholder={text('skins.searchPlaceholder')} value={filters.resultsQ} onChange={resultsQ=>change({resultsQ})}/>
    </div>
    {error&&<p className={`notice notice-danger ${galleryStyles.noticeAction}`} role="status"><span>{'kind' in error?text(`resultsError.${error.kind}`):error.text}</span><button className="ghost btn-sm" onClick={onRetry}>{text('skins.retry')}</button></p>}
    {result&&matching.length===0?<p className="notice" role="status">{rows.length?text('skins.noMatch'):text('skins.noRatings')}</p>:display==='podium'?<>
      {showPodium&&<RankingPodium entries={matching.slice(0,3).map(row=>({id:row.id,rank:row.rank,name:row.name,operator:group==='skins'?row.operator:undefined,image:row.image,value:`${primary(row).toFixed(2)}/10`,unit:weighted?text('skins.weightedUnit'):text('skins.averageUnit'),detail:<span className={styles.scoreDetails}><span>{weighted?text('skins.ratingsAverage',{count:row.ratings,average:(row.total/row.ratings).toFixed(2)}):text('skins.ratings',{count:row.ratings})}</span>{yourScore(row,{labelled:true})}</span>,onClick:()=>details(row),onArtClick:row.image?()=>openArt(row):undefined}))}/>}
      {matching.length>listStart&&<ScrollRow label={text('skins.rankingScores')} controls persistentScrollbar className={styles.rankingScroll}><table className={rankingStyles.table} aria-label={showPodium?text('skins.fromFourth'):text('skins.matching')}><thead><tr><th scope="col">#</th><th scope="col">{group==='skins'?text('skins.skin'):text('skins.operator')}</th><th scope="col">{weighted?text('skins.weightedUnit'):text('skins.averageUnit')}</th><th scope="col">{text('skins.column.yours')}</th></tr></thead><tbody>{matching.slice(listStart,shown).map(row=><tr key={row.id}><td>{row.rank}</td><td><div className={rankingStyles.entity}>{artwork(row,44)}<button className="btn-bare" aria-haspopup="dialog" onClick={()=>details(row)} aria-label={text('skins.showStats',{name:shownName(row)})}><span>{shownName(row)}{group==='skins'&&<small>{officialNames.operatorName(row.operator)}</small>}</span></button></div></td><td>{primary(row).toFixed(2)}/10<small className="hint"><br/>{weighted?text('skins.averageRatings',{count:row.ratings,average:(row.total/row.ratings).toFixed(2)}):text('skins.ratings',{count:row.ratings})}</small></td><td>{yourScore(row)}</td></tr>)}</tbody></table></ScrollRow>}
    </>:display==='tierlist'?<div aria-label={text('skins.tierListLabel')}>
      {[...groups].map(([tier,entries])=><section className={galleryStyles.tier} key={tier} aria-label={text(weighted?'skins.tierWeighted':'skins.tierAverage',{tier})}>
        <div className={galleryStyles.tierScore} aria-hidden="true">{tier}</div>
        <div className={galleryStyles.catalogue} data-compact={compact||undefined}>
          {entries.map(row=><div className={styles.tile} key={row.id}>
            <button type="button" className={`btn-bare pick-card pick-card-picture ${galleryStyles.art}`} onClick={()=>openArt(row)} disabled={!row.image}
              aria-haspopup="dialog" aria-label={text('skins.viewArt',{name:shownName(row)})} title={weighted?text('skins.tileWeighted',{name:shownName(row),score:primary(row).toFixed(2),count:row.ratings,average:(row.total/row.ratings).toFixed(2)}):text('skins.tileAverage',{name:shownName(row),score:primary(row).toFixed(2),count:row.ratings})}>
              {row.image?<ResponsiveSkinArtwork src={row.image} alt="" width={220} height={220} sizes={tierImageSizes}/>:<span className={`art-placeholder ${galleryStyles.missing}`}>{text('skins.noArtwork')}</span>}
            </button>
            <span><button className="btn-bare" onClick={()=>details(row)} aria-haspopup="dialog" aria-label={group==='skins'?text('skins.showStatsBy',{name:shownName(row),operator:officialNames.operatorName(row.operator)}):text('skins.showStats',{name:shownName(row)})}>{shownName(row)}</button></span>
            {group==='skins'&&<small>{officialNames.operatorName(row.operator)}</small>}
            {yourScore(row,{labelled:true,comparison:false})}
          </div>)}
        </div>
      </section>)}
    </div>:<ScrollRow label={text('skins.detailedStats')} controls persistentScrollbar className={styles.tableScroll}><table className={styles.table} aria-label={text('skins.detailedStats')}><thead><tr><th scope="col">{group==='skins'?text('skins.skin'):text('skins.operator')}</th>{sortColumns.map(column=><th scope="col" key={column.id} aria-sort={column.key?(activeSort===column.key?(filters.order==='asc'?'ascending':'descending'):'none'):undefined}>{column.key?<button className="ghost btn-sm" onClick={()=>change({sort:column.key,order:activeSort===column.key&&filters.order==='desc'?'asc':'desc'})}>{text(`skins.column.${column.id}`)} <span aria-hidden="true">{activeSort===column.key?(filters.order==='asc'?'↑':'↓'):'↕'}</span></button>:text(`skins.column.${column.id}`)}</th>)}</tr></thead><tbody>{sorted.slice(0,shown).map(row=><tr key={row.id}><td><div className={styles.tableEntity}>{artwork(row,36)}<button className="btn-bare" onClick={()=>details(row)} aria-haspopup="dialog" aria-label={text('skins.showStats',{name:shownName(row)})}><span>{shownName(row)}{group==='skins'&&<small>{officialNames.operatorName(row.operator)}</small>}</span></button></div></td>{weighted&&<td>{row.weightedScore.toFixed(2)}</td>}<td>{(row.total/row.ratings).toFixed(2)}</td><td>{yourScore(row)}</td><td>{row.stats?number(row.stats.median):'—'}</td><td>{row.stats?`${number(row.stats.q1)} – ${number(row.stats.q3)}`:'—'}</td><td>{row.stats?number(row.stats.q3-row.stats.q1):'—'}</td><td><button className={`ghost ${styles.plotButton}`} onClick={()=>details(row)} aria-haspopup="dialog" aria-label={text('skins.showDistribution',{name:shownName(row)})}><Plot row={row}/></button></td><td>{row.ratings.toLocaleString('en-US')}</td></tr>)}</tbody></table></ScrollRow>}
    <LoadOnScroll shown={Math.min(shown,matching.length)} total={matching.length} onMore={()=>setShown(n=>n+30)}/>
    </div>
    {selected&&<ImportDialog title={shownName(selected)} className={styles.detailDialog} dismissible={!viewing} onClose={()=>onChange({detail:''})} actions={!viewing&&<button className="ghost btn-sm" onClick={()=>onChange({detail:''})}>{text('skins.backToRanking')}</button>}>
      <div inert={!!viewing}><div className={styles.detailHeader}>{selected.image&&<button className={`btn-bare ${styles.detailArt}`} aria-haspopup="dialog" aria-label={text('skins.viewArt',{name:shownName(selected)})} onClick={()=>openArt(selected)}><ResponsiveSkinArtwork src={selected.image} alt="" width={100} height={120} sizes="100px"/></button>}<div>{group==='skins'&&<p className="entity-title entity-title-sm entity-title-name">{officialNames.operatorName(selected.operator)}</p>}<p className="hint">{text(group==='operators'?'skins.detailRatingsOperator':'skins.detailRatings',{rank:`#${selected.rank}`,ratings:selected.ratings,n:selected.ratings.toLocaleString('en-US')})}</p>{weighted&&<p>{text('skins.weightedScore',{score:selected.weightedScore.toFixed(2)})}</p>}<p>{text('skins.averageScore',{score:(selected.total/selected.ratings).toFixed(2)})}</p>{yourScore(selected,{labelled:true})}{selected.ratings<5&&<p className="hint">{text('skins.smallSample')}</p>}</div></div>
      {selected.stats&&selected.histogram?<>
        <h3 className="section-title">{text('skins.boxPlot')}</h3><Plot row={selected} large/>
        <h3 className={`section-title ${styles.chartTitle}`}>{text('skins.distribution')}</h3><RatingDistribution row={selected} name={shownName(selected)}/>
        <dl className={styles.summary}>{([['p5',selected.stats.p5],['q1',selected.stats.q1],['median',selected.stats.median],['q3',selected.stats.q3],['p95',selected.stats.p95],['min',selected.stats.min],['max',selected.stats.max],['deviation',selected.stats.deviation]] as const).map(([id,value])=><div key={id}><dt>{text(`skins.stat.${id}`)}</dt><dd>{number(value)}</dd></div>)}<div><dt>{text('skins.stat.modes')}</dt><dd>{selected.stats.modes.map(number).join(', ')}</dd></div></dl>
        <details className={styles.breakdown}><summary>{text('skins.counts')}</summary><table className={styles.countTable} aria-label={text('skins.countsLabel')}><thead><tr><th scope="col">{text('skins.score')}</th><th scope="col">{text('skins.ratingsColumn')}</th><th scope="col">{text('skins.share')}</th></tr></thead><tbody>{selected.histogram.map((count,i)=><tr key={i}><th scope="row">{i+1}/10</th><td>{count.toLocaleString('en-US')}</td><td>{number(count/selected.ratings*100)}%</td></tr>)}</tbody></table></details>
      </>:<p className="notice">{text('skins.noDetail')}</p>}
      </div>{viewer}
    </ImportDialog>}
    {viewing&&!selected&&<ImportDialog title={officialNames.outfitName({name:viewing.name,model:viewing.operator})} dismissible={false} onClose={()=>setViewing(null)}>{viewer}</ImportDialog>}
  </>;
}
