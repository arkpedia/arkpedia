import { useEffect, useRef, useState } from 'react';
import { useAccount } from '@/lib/account/accountStore';
import { useRouter } from 'next/router';
import { useCommunitySharing } from '@/lib/community/SharingProvider';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { friendRequest } from '@/lib/friends/useSharedFriends';
import type { ProfileSharingState } from '@/lib/friends/sharedProfile';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { NoticeError, useNoticeText } from '@/components/community/notice';
import { FRIENDS_TEXT } from './strings';
import { friendsNotice, type FriendsNotice } from './friendsNotice';

/** Copies the reader's direct profile link. `onMessage` takes what it has to say, to show where the caller shows its notices. */
export default function ProfileLink({label,onMessage}:{label?:string;onMessage?:(notice:FriendsNotice|null,error?:boolean)=>void}) {
  const account=useAccount(),text=useSiteText(FRIENDS_TEXT),say=useNoticeText(FRIENDS_TEXT);
  const router=useRouter(),sharing=useCommunitySharing(),sync=useCloudSync();
  const identity=`${sync.remote?.user.id}:${account?.server}:${account?.profile?.uid}:${account?.importedAt}`;
  const currentIdentity=useRef(identity);currentIdentity.current=identity;
  const [busy,setBusy]=useState(false),[message,setMessage]=useState<FriendsNotice|null>(null),[failed,setFailed]=useState(false),[link,setLink]=useState('');
  useEffect(()=>{setLink('');setMessage(null);setFailed(false);},[identity]);
  async function copy(){
    const capture=identity;
    setBusy(true);setMessage(null);setLink('');setFailed(false);
    try{
      const state=sharing.state?.profileLink?await friendRequest<ProfileSharingState>('?mine=1',{signal:AbortSignal.timeout(15000)}):null;
      if(currentIdentity.current!==capture)return;
      if(!state?.enabled||!state.id){await router.replace({pathname:router.pathname,query:{...router.query,settings:'community'}},undefined,{shallow:true,scroll:false});return;}
      if(state.owner!==sync.remote?.user.id)throw new NoticeError<'link.accountChanged'>({key:'link.accountChanged'});
      const url=new URL(`/friends/profile?id=${state.id}`,window.location.origin).href;
      try{await navigator.clipboard.writeText(url);setMessage({key:'link.copied'});onMessage?.({key:'link.copied'});}
      catch{setLink(url);setMessage({key:'link.open'});}
    }catch(reason){if(currentIdentity.current!==capture)return;const said=reason instanceof NoticeError?reason.notice as FriendsNotice:friendsNotice(reason,'link.failed');setFailed(true);setMessage(said);onMessage?.(said,true);}
    finally{setBusy(false);}
  }
  return <><button type="button" className="btn-sm" disabled={busy||sharing.busy||sync.status==='loading'} onClick={()=>void copy()}>{busy?text('link.checking'):label??text('link.copy')}</button>
    {!onMessage&&message&&<p role={failed?'alert':'status'}>{say(message)}</p>}
    {link&&<a href={link} target="_blank" rel="noopener noreferrer">{text('link.view')}</a>}
  </>;
}
