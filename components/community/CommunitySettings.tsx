import ProfileLink from '@/components/friends/ProfileLink';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAccount } from '@/lib/account/accountStore';
import { useCommunitySharing } from '@/lib/community/SharingProvider';
import { COMMUNITY_OFF, type CommunityChoices } from '@/lib/community/model';
import InfoPopover from '@/components/ui/InfoPopover';
import styles from './Community.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { withNodes } from '@/lib/i18n/messageNodes';
import { COMMON_TEXT } from '@/components/ui/strings';
import { COMMUNITY_TEXT } from './strings';

export default function CommunitySettings(){
  const account=useAccount(),sharing=useCommunitySharing(),text=useSiteText(COMMUNITY_TEXT),common=useSiteText(COMMON_TEXT);
  const [choices,setChoices]=useState<CommunityChoices>(COMMUNITY_OFF),[dirty,setDirty]=useState(false);
  useEffect(()=>{if(!dirty)setChoices(sharing.state?{stats:sharing.state.stats,allowFollowing:!!sharing.state.allowFollowing,profileLink:!!sharing.state.profileLink,profileAutoUpdate:!!sharing.state.profileAutoUpdate,shareTag:sharing.state.shareTag&&sharing.state.openRequests,openRequests:sharing.state.shareTag&&sharing.state.openRequests}:COMMUNITY_OFF);},[sharing.state,dirty]);
  const change=(key:'stats'|'supports'|'allowFollowing'|'profileLink'|'profileAutoUpdate',value:boolean)=>{
    setDirty(true);
    setChoices(previous=>({
      ...previous,
      ...(key==='supports'?{shareTag:value,openRequests:value}:{[key]:value}),
      ...(key==='profileLink'?{profileAutoUpdate:value&&(!sharing.state?.profileLink||!!sharing.state.profileAutoUpdate)}:{}),
    }));
  };
  const slots=account?.profile?.friendSlots,available=slots?Math.max(0,slots.limit-slots.used):null;
  const onlyWithdrawing=!!sharing.state&&Object.entries(choices).every(([key,value])=>!value||sharing.state![key as keyof CommunityChoices]);
  return <div className={`${styles.sharing} reading-copy`}>
    <div className="account-shortcuts"><h3>{text('sharing.title')}</h3><InfoPopover label={text('sharing.howLabel')}><p>{text('sharing.how')}</p></InfoPopover></div>
    <div className="account-shortcuts">
      <label className="check"><input type="checkbox" checked={choices.stats} disabled={sharing.busy} onChange={e=>change('stats',e.target.checked)} />{text('sharing.stats')}</label>
      <InfoPopover label={text('sharing.statsLabel')}><p>{text('sharing.stats1')}</p><p>{text('sharing.stats2')}</p><p>{text('sharing.stats3')}</p></InfoPopover>
    </div>
    <div className="account-shortcuts">
      <label className="check"><input type="checkbox" checked={choices.shareTag&&choices.openRequests} disabled={sharing.busy} onChange={e=>change('supports',e.target.checked)} />{text('sharing.supports')}</label>
      <InfoPopover label={text('sharing.supportsLabel')}><p>{text('sharing.supports1')}</p><p>{withNodes(params=>account?text('sharing.importedTagServer',params):text('sharing.importedTag',params),{tag:<strong>{account?.doctor??text('sharing.importFirst')}</strong>},account?{server:common(`server.${account.server}`)}:{})}</p><p>{text('sharing.supports2')}</p><p>{text('sharing.supports3')}</p><p>{text('sharing.supports4')}</p><p>{text('sharing.supports5')}</p><p>{text('sharing.supports6')}</p></InfoPopover>
    </div>
    <div className="account-shortcuts">
      <label className="check"><input type="checkbox" checked={choices.allowFollowing} disabled={sharing.busy} onChange={e=>change('allowFollowing',e.target.checked)} />{text('sharing.following')}</label>
      <InfoPopover label={text('sharing.followingLabel')}><p>{text('sharing.following1')}</p><p>{text('sharing.following2')}</p><p>{text('sharing.following3')}</p></InfoPopover>
    </div>
    <div className="account-shortcuts">
      <label className="check"><input type="checkbox" checked={choices.profileLink} disabled={sharing.busy||!sharing.state||(!account&&!choices.profileLink)} onChange={e=>change('profileLink',e.target.checked)} />{text('sharing.profileLink')}</label>
      <InfoPopover label={text('sharing.profileLinkLabel')}><p>{text('sharing.profileLink1')}</p><p>{text('sharing.profileLink2')}</p><p>{text('sharing.profileLink3')}</p></InfoPopover>
      {choices.profileLink&&sharing.state?.profileLink&&<ProfileLink label={text('sharing.copyLink')} />}
    </div>
    {choices.profileLink&&<div className="account-shortcuts">
      <label className="check"><input type="checkbox" checked={choices.profileAutoUpdate} disabled={sharing.busy||(!account&&!choices.profileAutoUpdate)} onChange={e=>change('profileAutoUpdate',e.target.checked)} />{text('sharing.autoUpdate')}</label>
    </div>}
    <p role="status">{sharing.state?.reportedFull?text('sharing.status.reportedFull'):sharing.state?.listed?text('sharing.status.listed'):choices.openRequests
      ? available===null?text('sharing.status.unknownSlots'):available===0?text('sharing.status.full'):text('sharing.status.open',{count:available})
      :text('sharing.status.off')}</p>
    {sharing.error&&<p role="alert">{'kind' in sharing.error?text(`sharing.error.${sharing.error.kind}`):sharing.error.text}</p>}
    <div className="account-shortcuts">
      <button type="button" className="primary btn-sm" disabled={sharing.busy||!sharing.state||(!dirty&&(!choices.profileLink||account?.importedAt===sharing.state?.profileImportedAt))||(!account&&!onlyWithdrawing)} onClick={()=>void sharing.save(choices).then(ok=>{if(ok)setDirty(false);})}>{sharing.busy?text('sharing.saving'):text('sharing.save')}</button>
      <button type="button" className="ghost btn-sm" disabled={sharing.busy||!sharing.state} onClick={()=>void sharing.stop().then(ok=>{if(ok){setDirty(false);setChoices(COMMUNITY_OFF);}})}>{text('sharing.stop')}</button>
      {(!sharing.state||sharing.error)&&<button type="button" className="ghost btn-sm" disabled={sharing.busy} onClick={()=>{setDirty(false);void sharing.refresh();}}>{text('sharing.reload')}</button>}
      <Link href="/community/support-units">{text('sharing.findSupports')}</Link>
    </div>
  </div>;
}
