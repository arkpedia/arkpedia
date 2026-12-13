import { useState } from 'react';
import Link from 'next/link';
import ActionPopover from '@/components/ui/ActionPopover';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import type { SupportPlayer } from '@/lib/community/model';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { withNodes } from '@/lib/i18n/messageNodes';
import { COMMUNITY_TEXT } from './strings';
import { NoticeError, noticeOf, useNoticeText, type Notice } from './notice';

export interface AvailabilityResult {fullReports:number;openReports:number;hidden:boolean}
export default function SupportAvailability({row,onReport}:{row:SupportPlayer;onReport:(result:AvailabilityResult)=>void}){
  const {remote}=useCloudSync(),[busy,setBusy]=useState(false),[message,setMessage]=useState<Notice<keyof typeof COMMUNITY_TEXT.messages>|null>(null);
  const text=useSiteText(COMMUNITY_TEXT),say=useNoticeText(COMMUNITY_TEXT);
  async function report(status:'full'|'open'|null){
    if(!remote||busy)return;setBusy(true);setMessage(null);
    try{
      const response=await fetch('/api/community/availability',{method:status?'POST':'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:remote.user.id,listing:row.id.split(':')[0],importedAt:row.importedAt,status})});
      const result=await response.json();if(!response.ok)throw result.error!=null?Error(result.error):new NoticeError({key:'report.failed'});
      setMessage({key:status?status==='full'?'report.reportedFull':'report.reportedOpen':'report.removed'});onReport(result);
    }catch(e){setMessage(noticeOf(e,'report.failed'));}
    finally{setBusy(false);}
  }
  return <div>
    <ActionPopover label={text('report.label',{tag:row.friendTag})} trigger={text('report.trigger')} textTrigger>
      {remote?<><p>{text('report.checked')}</p><div className="account-shortcuts"><button type="button" className="ghost btn-sm" disabled={busy} onClick={()=>void report('full')}>{text('report.full')}</button><button type="button" className="ghost btn-sm" disabled={busy} onClick={()=>void report('open')}>{text('report.open')}</button><button type="button" className="ghost btn-sm" disabled={busy} onClick={()=>void report(null)}>{text('report.remove')}</button></div></>:<p className="reading-copy">{withNodes(params=>text('report.logIn',params),{logIn:<Link prefetch={false} href="/account">{text('report.logInLink')}</Link>})}</p>}
      <p role="status">{busy?text('report.saving'):say(message)}</p>
    </ActionPopover>
    {(row.fullReports>0||row.openReports>0)&&<p>{text('report.recent',{full:row.fullReports,open:row.openReports})}</p>}
  </div>;
}
