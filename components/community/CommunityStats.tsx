import { useEffect, useState } from 'react';
import OperatorStatsBars from './OperatorStatsBars';
import { COMMUNITY_MIN_SAMPLE, type CommunityStats as Stats } from '@/lib/community/model';
import { type ServerId } from '@/lib/account-import/records';
import StyledSelect from '@/components/ui/StyledSelect';
import InfoPopover from '@/components/ui/InfoPopover';
import CommunityContributionFooter from './CommunityContributionFooter';
import styles from './Community.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMUNITY_TEXT } from './strings';
import { useNoticeText, type Notice } from './notice';

type CommunityKey = keyof typeof COMMUNITY_TEXT.messages;

export default function CommunityStats({operator,skin,skills=0,skillNames=[],skillIcons=[],maxElite=2,modules=[],compact=false}:{operator?:string;skin?:string;skills?:number;skillNames?:(string|null|undefined)[];skillIcons?:(string|null|undefined)[];rarity?:number;maxElite?:number;modules?:{index:number;label:string}[];compact?:boolean}){
  const [server,setServer]=useState<ServerId|'all'>('all'),[data,setData]=useState<Stats|null>(null),[error,setError]=useState<Notice<CommunityKey>|null>(null),[retry,setRetry]=useState(0);
  const text=useSiteText(COMMUNITY_TEXT),say=useNoticeText(COMMUNITY_TEXT);
  useEffect(()=>{
    const controller=new AbortController();setData(null);setError(null);
    const query=new URLSearchParams({server,...(operator?{operator}:{skin:skin??''})});
    void fetch(`/api/community/stats?${query}`,{signal:controller.signal,cache:'no-store'}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error);if(!controller.signal.aborted)setData(result);}).catch(e=>{if(controller.signal.aborted)return;const message=e?.message;setError(message==null?{key:'stats.loadFailed'}:message?{text:message}:null);});
    return()=>controller.abort();
  },[server,operator,skin,retry]);
  const percent=(count:number|undefined,total:number|undefined)=>count===undefined||!total?'—':`${(100*count/total).toFixed(1)}%`;
  const metric=(label:string,count:number|undefined,total:number|undefined)=><div key={label}><dt>{label}</dt><dd>{percent(count,total)}</dd></div>;
  return <div className={`${styles.stats} ${compact?styles.compact:''} reading-copy`}>
    <div className={styles.statsHeader}><div className="account-shortcuts"><h2 className={compact?'entity-title entity-title-sm':undefined}>{text('stats.title')}</h2>
      <InfoPopover label={text('stats.howLabel')}>
        <p>{text(operator?'stats.how.operator':'stats.how.latest')}</p>
        <ul>
          <li>{text('stats.how.owned')}</li>
          {operator&&<>
            <li>{text('stats.how.promotion')}</li>
            {maxElite>=2&&<li>{text('stats.how.mastery')}</li>}
            <li>{text('stats.how.modules')}</li>
            <li>{text('stats.how.segments')}</li>
          </>}
          {skin&&<li>{text('stats.how.equipped')}</li>}
        </ul>
        <p>{text('stats.how.sample',{count:COMMUNITY_MIN_SAMPLE})}</p>
      </InfoPopover>
    </div>
    <div className={styles.statsControls}>
      <StyledSelect label={text('stats.server')} value={server} onChange={v=>setServer(v as ServerId|'all')} options={(['all','en','jp','kr'] as const).map(value=>({value,label:text(`stats.server.${value}`)}))} />
    </div>
    </div>
    {error?<p role="status">{say(error)} <button type="button" className="ghost btn-sm" onClick={()=>setRetry(v=>v+1)}>{text('stats.retry')}</button></p>:!data?<p role="status">{text('stats.loading')}</p>:<>
      {skin&&<p>{data.owned!==null?text('stats.contributorsOwners',{contributors:data.contributors,owners:data.owned}):text('stats.contributors',{contributors:data.contributors})}</p>}
      {data.owned===null?<p>{server==='all'?text('stats.waitingAll',{count:COMMUNITY_MIN_SAMPLE}):text('stats.waitingRegion',{count:COMMUNITY_MIN_SAMPLE})}</p>:operator&&!data.contributors?<p role="status">{text('stats.noImports')}</p>:operator?<OperatorStatsBars data={data} operator={operator} skillNames={skillNames} skillIcons={skillIcons} skills={skills} maxElite={maxElite} modules={modules}/>:<dl className={styles.metrics}>
        {metric(text('stats.owned'),data.owned,data.contributors)}
        {skin&&metric(text('stats.equipped'),data.equipped,data.equipmentOwners)}
      </dl>}
      {data.owned!==null&&data.contributors>0&&((operator&&(!data.builds||maxElite>=2&&skills>0&&!data.masteryOwners||modules.length>0&&!data.moduleOwners))||(skin&&!data.equipmentOwners))&&<p>{text('stats.dash')}</p>}
    </>}
    <CommunityContributionFooter />
  </div>;
}
