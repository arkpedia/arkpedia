import {endfieldResults} from '@/lib/polls/endfield-results';
import {EndfieldResultGrid} from './EndfieldPollResults';
import {ENDFIELD_POLL} from '@/lib/polls/endfield';
import {useMemo,useState,type ReactNode} from 'react';
import Link from 'next/link';
import {usePullPollResults} from '@/lib/polls/usePullPollResults';
import {stampKey,type Ballot,type PollBanner,type PollPortrait,type PollBannerResult,type Stamp,type PollOperatorResult,type OwnedPotentials} from '@/lib/polls/pull-poll';
import {formatDayMonthYear} from '@/lib/pulls/format';
import {BannerArt,OperatorTile,useBannerTitle} from './PullPollVisuals';
import PullPollOperatorResults from './PullPollOperatorResults';
import styles from './PullPoll.module.css';
import {pollPercent as percent,resultChoices,type PollResultChoice} from '@/lib/polls/pull-poll-share';
import PullPollShareImage from './PullPollShareImage';
import {useSiteLocale, useSiteText} from '@/lib/i18n/useSiteText';
import {withNodes} from '@/lib/i18n/messageNodes';
import {useOfficialRecordNames} from '@/lib/i18n/useOfficialRecordNames';
import {POLLS_TEXT} from './strings';
/** The answer most of a banner's answers chose, and its share: the page stamps it on the art. */
export function resultVerdict(row:PollBannerResult):{value:Stamp&PollResultChoice;percent:number}{
  const verdict=resultChoices(row).reduce((highest,choice)=>choice.count>highest.count?choice:highest);
  return {value:verdict.choice,percent:percent(verdict.count,row.answers)};
}
export function ResultSplit({row,label}:{row:PollBannerResult;label?:string}){
  const text=useSiteText(POLLS_TEXT);
  const choices=resultChoices(row);
  const description=choices.map(choice=>text('split.choice',{choice:text(`choice.${choice.choice}`),percent:percent(choice.count,row.answers)})).join(', ');
  return <div className="poll-result-split" role="img" aria-label={label?text('split.labelled',{label,description}):description}>
    {choices.map(({choice,count})=><span key={choice} data-choice={choice} style={{width:`${row.answers?count/row.answers*100:0}%`}}/>)}</div>;
}
export default function PullPollResults({banners,portraits,ballot,detailed=false,owned={},ownedBanners,edition,closed,displayControl}:{closed:boolean;displayControl:ReactNode;edition:'pull-or-skip' | typeof ENDFIELD_POLL;banners:PollBanner[];portraits:Record<string,PollPortrait>;ballot:Ballot;detailed?:boolean;owned?:OwnedPotentials;ownedBanners:string[]}){
  const [selected,setSelected]=useState<PollOperatorResult|null>(null);
  const {result,error,retry}=usePullPollResults(edition);
  const [exportOpen,setExportOpen]=useState(false);
  const endfield = edition === ENDFIELD_POLL;
  const text=useSiteText(POLLS_TEXT),bannerTitle=useBannerTitle(),officialNames=useOfficialRecordNames();
  const locale = useSiteLocale();
  const operatorName=(name:string)=>officialNames.operatorName(name);
  const ids=new Set(banners.map(b=>b.id));
  const operatorRows=useMemo(()=>result?.operators.filter(row=>banners.some(b=>b.id===row.banner&&b.operators.includes(row.name)))??[],[result,banners]);
  const most=[...operatorRows].filter(r=>r.answers).sort((a,b)=>b.want/b.answers-a.want/a.answers||b.answers-a.answers)[0];
  const max=[...operatorRows].filter(r=>r.answers&&r.maxPotential).sort((a,b)=>b.maxPotential/b.answers-a.maxPotential/a.answers)[0];
  const answered=result?.banners.filter(r=>ids.has(r.id)&&r.answers)??[];
  const skipped=answered.filter(r=>r.skip>0).sort((a,b)=>b.skip/b.answers-a.skip/a.answers)[0];
  const ranked=endfield&&result?endfieldResults(banners,result.banners):null;
  return <div className={styles.results}>
    <div className={styles.resultsIntro} data-reveal={endfield || undefined}>
      {endfield && displayControl}
      {(!error || result) && <p>{result?text(endfield?'results.introPlayers':'results.introDoctors',{ballots:result.ballots,n:result.ballots.toLocaleString(locale)}):text('results.loading')}
        {endfield && !!answered.length && <span className="hint">{text('results.hintEndfield')}</span>}
        {(!closed || !endfield) && <span className="hint">{text('results.updates')}</span>}
      </p>}
      <button className="ghost btn-sm" disabled={!answered.length} onClick={()=>setExportOpen(true)} aria-haspopup="dialog">{text('results.export')}</button>
    </div>
    {exportOpen&&result&&<PullPollShareImage banners={ranked?.map(({banner,rank})=>rank ? {...banner,name:text('results.pullRank',{rank})} : banner)??banners} results={result} initialDetailed={detailed} portraits={portraits} onClose={()=>setExportOpen(false)}/>}
    {error&&<p className="notice notice-danger notice-action" role="status"><span>{'kind' in error?text(`resultsError.${error.kind}`):error.text}</span><button className="ghost btn-sm" onClick={retry}>{text('results.retry')}</button></p>}
    {result&&(endfield?!answered.length:!result.ballots)&&<p className="notice">{text(closed?'results.noEntries':endfield?'results.emptyPlayer':'results.emptyDoctor')}</p>}
    {detailed&&!endfield&&result&&result.ballots>0&&<div className={styles.resultHighlights}>
      {most&&<div className={styles.resultHighlight}><OperatorTile name={most.name} portraits={portraits}/><div><span className="label-tag">{text('results.mostWanted')}</span><strong>{operatorName(most.name)}</strong><span className="hint">{text('results.wantCopy',{percent:percent(most.want,most.answers)})}</span></div></div>}
      {skipped&&<div className={styles.resultHighlight}><div><span className="label-tag">{text('results.mostSkipped')}</span><strong>{bannerTitle(banners.find(b=>b.id===skipped.id)!)}</strong><span className="hint">{text('results.skipShare',{percent:percent(skipped.skip,skipped.answers)})}</span></div></div>}
      {max&&<div className={styles.resultHighlight}><OperatorTile name={max.name} portraits={portraits}/><div><span className="label-tag">{text('results.whale')}</span><strong>{operatorName(max.name)}</strong><span className="hint">{text('results.p6',{percent:percent(max.maxPotential,max.answers)})}</span></div></div>}
    </div>}
    {endfield ? ranked && answered.length>0 && <EndfieldResultGrid rows={ranked} detailed={detailed} ballot={ballot}/> : <>
    {detailed&&<><h2 className="section-title">{text('results.byBanner')}</h2>
    <p className="hint">{text('results.hint')}</p></>}
    <div className={detailed?styles.banners:styles.simpleGrid}>{banners.map(banner=>{
      const row=result?.banners.find(r=>r.id===banner.id),mine=ownedBanners.includes(banner.id)?'owned':stampKey(ballot[banner.id],banner,portraits,owned);
      return <article key={banner.id} className={detailed?`${styles.resultBanner} poll-banner-surface`:`${styles.simpleBanner} panel`} aria-label={text('results.bannerLabel',{banner:bannerTitle(banner)})}>
        <BannerArt banner={banner} portraits={portraits} stamp={row?.answers?(verdict=>({value:verdict.value,label:text(`stamp.result.${verdict.value}`,{percent:verdict.percent})}))(resultVerdict(row)):undefined}/>
        <div className={styles.resultBody}><div className={styles.resultHeading}>{!banner.artwork && <h3 className="entity-title entity-title-sm entity-title-name">{bannerTitle(banner)}</h3>}<span className="hint">{detailed && !banner.artwork?`${formatDayMonthYear(banner.start, locale)} – ${formatDayMonthYear(banner.end, locale)}`:row?.answers?text('results.answers',{count:row.answers.toLocaleString('en-US')}):text('results.noAnswers')}</span>{detailed&&mine&&<span className="poll-your-choice" data-stamp={mine}>{text('results.you',{choice:text(`mine.${mine}`)})}</span>}</div>
          {detailed&&(row?.answers?<><div className={styles.resultLegend}>{resultChoices(row).map(({choice,count})=><span key={choice}><i data-choice={choice}/>{text(`choice.${choice}`)}<b>{percent(count,row.answers)}%</b></span>)}<span className="hint">{text('results.answers',{count:row.answers.toLocaleString('en-US')})}</span></div><ResultSplit row={row}/></>:<span className="hint">{text('results.noBannerAnswers')}</span>)}
          {detailed&&banner.operators.length>0&&<div className={styles.resultOperators}>{banner.operators.map(name=>{const op=operatorRows.find(r=>r.banner===banner.id&&r.name===name);return <button key={name} className={`btn-bare ${styles.resultOperator}`} onClick={()=>setSelected(op??{banner:banner.id,name,answers:0,want:0,maybe:0,no:0,totalPotential:0,maxPotential:0,potentials:[0,0,0,0,0,0]})} aria-haspopup="dialog" aria-label={text('results.viewOperator',{name:operatorName(name),banner:bannerTitle(banner)})}><OperatorTile name={name} portraits={portraits} small/><div><strong>{operatorName(name)}</strong><ResultSplit label={operatorName(name)} row={{id:name,answers:op?.answers??0,pull:op?.want??0,maybe:op?.maybe??0,skip:op?.no??0,owned:op?.owned??0}}/></div><span className={styles.operatorPercent}>{op?<>{withNodes(params=>text('results.want',params),{percent:<b>{percent(op.want,op.answers)}%</b>})}<br/>{op.want?text('results.average',{potential:(op.totalPotential/op.want).toFixed(1)}):text('results.noCopies')}</>:text('results.noOperatorAnswers')}</span></button>;})}</div>}
        </div>
      </article>;
    })}</div>
    {selected&&<PullPollOperatorResults row={operatorRows.find(row=>row.banner===selected.banner&&row.name===selected.name)??selected} portrait={portraits[selected.name]} onClose={()=>setSelected(null)}/>}
    </>}
    <Link className="ghost btn-sm" href="/polls">{text('results.back')}</Link>
  </div>;
}
