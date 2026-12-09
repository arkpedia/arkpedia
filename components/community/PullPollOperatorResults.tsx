import {useState} from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import {ContentImg} from '@/components/content/ContentImage';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import type {PollOperatorResult,PollPortrait} from '@/lib/polls/pull-poll';
import styles from './PullPoll.module.css';
import {useSiteText} from '@/lib/i18n/useSiteText';
import {useOfficialRecordNames} from '@/lib/i18n/useOfficialRecordNames';
import {POLLS_TEXT} from './strings';
const potentialColors=['var(--teal)','var(--rarity-3)','var(--rarity-4)','var(--rarity-5)','var(--rarity-6)','var(--rarity-2)'];
export default function PullPollOperatorResults({row,portrait,onClose}:{row:PollOperatorResult;portrait?:PollPortrait;onClose:()=>void}){
  const [skip,setSkip]=useState(true),[maybe,setMaybe]=useState(true),[owned,setOwned]=useState(true);
  const text=useSiteText(POLLS_TEXT),name=useOfficialRecordNames().operatorName(row.name);
  // `id` keys a slice; `potential` is the level a potential slice counts, for its icon.
  const slices:{id:string;label:string;count:number;color:string;potential?:number}[]=[...(skip?[{id:'skip',label:text('want.dontWant'),count:row.no,color:'var(--danger)'}]:[]),...(maybe?[{id:'maybe',label:text('want.niceToHave'),count:row.maybe,color:'var(--amber)'}]:[]),
    ...(owned?[{id:'owned',label:text('choice.owned'),count:row.owned??0,color:'var(--text-bright)'}]:[]),
    ...(row.potentials??[]).map((count,i)=>({id:`P${i+1}`,label:text('operator.potentialShort',{level:i+1}),count,color:potentialColors[i],potential:i+1}))];
  const total=slices.reduce((n,s)=>n+s.count,0);let angle=-Math.PI/2;
  return <ImportDialog title={text('operator.title',{name})} className={styles.operatorDialog} onClose={onClose}>
    <div className={styles.operatorResultLayout}>
      <div className={styles.operatorResultArt}>{(portrait?.art??portrait?.icon)&&<ContentImg src={(portrait?.art??portrait?.icon)!} alt={text('operator.artAlt',{name})} width={480} height={600}/>}</div>
      <div><p className="hint">{text('operator.answers',{count:row.answers})}</p>
        <div className={styles.chartFilters}><label className="check"><input type="checkbox" checked={skip} onChange={e=>setSkip(e.target.checked)}/>{text('operator.includeSkip')}</label><label className="check"><input type="checkbox" checked={maybe} onChange={e=>setMaybe(e.target.checked)}/>{text('operator.includeMaybe')}</label><label className="check"><input type="checkbox" checked={owned} onChange={e=>setOwned(e.target.checked)}/>{text('operator.includeOwned')}</label></div>
        {!total?<p className="notice">{text('operator.noMatch')}</p>:<svg className={styles.pieChart} viewBox="0 0 240 240" role="img" aria-label={text('operator.pie',{name,count:total})}>{slices.filter(s=>s.count).map(slice=>{
          const start=angle,end=angle+slice.count/total*Math.PI*2;angle=end;
          const path=`M 120 120 L ${120+100*Math.cos(start)} ${120+100*Math.sin(start)} A 100 100 0 ${end-start>Math.PI?1:0} 1 ${120+100*Math.cos(end)} ${120+100*Math.sin(end)} Z`;
          return slice.count===total?<circle key={slice.id} cx="120" cy="120" r="100" fill={slice.color}><title>{text('operator.sliceAll',{label:slice.label,count:slice.count})}</title></circle>:<path key={slice.id} d={path} fill={slice.color} stroke="var(--panel)" strokeWidth="1"><title>{text('operator.slice',{label:slice.label,count:slice.count,percent:Math.round(slice.count/total*100)})}</title></path>;
        })}</svg>}
        <dl className={styles.chartLegend}>{slices.map(slice=><div key={slice.id}><dt><i style={{background:slice.color}}/>{slice.potential!==undefined&&<OperatorGameIcon essential={`Potential ${slice.potential}`} label={text('want.potential',{level:slice.potential})} size={18}/>} {slice.label}</dt><dd>{slice.count} · {total?Math.round(slice.count/total*100):0}%</dd></div>)}</dl>
        {!row.potentials&&<p className="hint">{text('operator.unavailable')}</p>}
      </div>
    </div>
  </ImportDialog>;
}
