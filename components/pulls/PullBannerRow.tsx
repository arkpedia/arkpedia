import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import NumberInput from '@/components/ui/NumberInput';
import { useEffect, useMemo, useState } from 'react';
import type { BannerGoal, BudgetRow } from '@/lib/pulls/plan';
import { formatChance, type BannerOdds, type OddsErrorKind, type OddsRequest, type OddsResult } from '@/lib/pulls/probability';
import { OperatorGoals } from './OperatorGoals';
import styles from '@/styles/pulls/pulls-workspace.module.css';
import { ContentImg } from '@/components/content/ContentImage';
import { formatDayMonth, pullTiming } from '@/lib/pulls/format';
import XButton from '@/components/ui/XButton';
import Readout from '@/components/ui/Readout';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';

export default function PullBannerRow({row,index=0,rules,expanded,onExpand,onAvailable,onChange,onRemove}: {row:BudgetRow;/** Its place in the plan, so a change ticks down the rows in order (components/ui/Readout). */index?:number;rules?:BannerOdds;expanded:boolean;onExpand:()=>void;onAvailable:()=>void;onChange:(goal:BannerGoal)=>void;onRemove:()=>void}) {
  const text = useSiteText(PULLS_TEXT);
  const timingLabel = useTimingLabel();
  const locale = useSiteLocale();
  /* `error`: the worker's kind (OddsErrorKind), or 'crashed' when the worker itself failed. */
  const [response,setResponse] = useState<{key:string; result?:OddsResult; error?:OddsErrorKind|'crashed'}|null>(null);
  const request = useMemo<OddsRequest|null>(()=>!row.issue && rules && row.goal.targets?.length ? {rules,pulls:row.goal.pulls,targets:row.goal.targets,spark:row.goal.includeSpark ?? false,roster:row.goal.rateUpRoster}:null,[rules,row.goal,row.issue]);
  const key=JSON.stringify(request);
  useEffect(()=>{
    if(!request)return;
    let worker:Worker|undefined;
    const timer=setTimeout(()=>{
      worker=new Worker(new URL('../../lib/pulls/probability.worker.ts',import.meta.url));
      worker.onmessage=e=>{setResponse({key,...e.data});worker?.terminate();};
      worker.onerror=()=>setResponse({key,error:'crashed'});
      worker.postMessage(request);
    },300);
    return()=>{clearTimeout(timer);worker?.terminate();};
  },[key,request]);
  const result=response?.key===key?response.result:undefined;
  const error=response?.key===key?response.error:undefined;
  const names=row.goal.targets?.map(t=>t.name).join(' · ') || row.banner?.sixStars.join(' · ') || text('row.selectGoals');
  const label=row.banner?.announcedBannerName ?? bannerDisplayName(row.goal.banner);
  const timing=pullTiming(row.banner);
  const date=formatDayMonth(row.goal.spendOn, locale);
  return <article className={styles.banner} data-expanded={expanded}>
    <div className={styles.bannerRow}>
      <button className={styles.bannerIdentity} type="button" onClick={onExpand} aria-expanded={expanded} aria-label={text('row.edit',{banner:label})}>
        {row.banner?.image ? <ContentImg src={row.banner.image} alt="" width="96" height="60" /> : <span className={styles.bannerArtPending} aria-hidden="true" />}
        <span><strong>{names}</strong><small>{label.replace(/^\[[^\]]*\]\s*/,'')}</small><em>{expanded?text('row.hideGoals'):text('row.editGoals')} <span aria-hidden="true">{expanded?'−':'+'}</span></em></span>
      </button>
      <div className={styles.date}><span className={styles.mobileLabel}>{text('columns.until')}</span><b>{date}</b><small>{row.expired ? text('row.closed') : row.issue ? text('row.checkSchedule') : timingLabel(timing)}</small></div>
      <label className={styles.budget}><span className={styles.mobileLabel}>{text('columns.pulls')}</span><NumberInput aria-label={text('row.budget',{banner:label})} data-pull-budget={row.goal.banner} min="0" max="100000" inputMode="numeric" value={row.goal.pulls} onFocus={e=>e.currentTarget.select()} onChange={e=>onChange({...row.goal,pulls:Math.max(0,Math.min(100000,Math.floor(Number(e.target.value)||0)))})} /></label>
      <div className={styles.figure}><span className={styles.mobileLabel}>{text('columns.available')}</span><button type="button" className={`ghost ${styles.available}`} disabled={!!row.issue} aria-haspopup="dialog" aria-label={row.issue ? text('row.availableUnknown',{banner:label}) : text('row.availableCount',{count:row.available,banner:label})} onClick={onAvailable}><b><Readout value={row.issue?'—':row.available} index={index} /></b></button><small>{[row.free > 0 && text('row.bannerFree', { count: row.free }), row.packTickets > 0 && text('packs.row', { count: row.packTickets })].filter(Boolean).join(' · ')}</small></div>
      <div className={`${styles.figure} ${styles.chance}`} title={error==='crashed'?text('row.unavailable'):error&&text(`odds.error.${error}`)}><span className={styles.mobileLabel}>{text('columns.allGoals')}</span><b><Readout value={result?formatChance(result.all):error?'—':request?'…':'—'} index={index} quiet={!result&&!error&&!!request} /></b><small>{error?text('row.unavailable'):request?text(result?.method==='simulation'?'row.estimated':'row.calculated'):''}</small></div>
      <div className={`${styles.figure} ${row.remaining<0?styles.negative:''}`}><span className={styles.mobileLabel}>{text('columns.left')}</span><b><Readout value={row.issue?'—':row.remaining} index={index} /></b><small>{row.shortfall?text('row.shortfall'):''}</small></div>
      <XButton className={styles.remove} onClick={onRemove} label={text('row.remove',{banner:label})} />
    </div>
    {expanded && <div className={`${styles.goalEditor} pulls-banner-editor`}>
      <OperatorGoals rules={rules} inactive={!!row.issue} goal={row.goal} onChange={onChange}><span /></OperatorGoals>
      {row.issue && <p className="hint" role="status">{text(`issue.${row.issue}`)}</p>}
    </div>}
  </article>;
}
