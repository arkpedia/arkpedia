import { useCallback, useMemo, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import ProfileCard from '@/components/account/ProfileCard';
import { tabPanelProps } from '@/components/ui/Tabs';
import AccountContentTabs from '@/components/account/AccountContentTabs';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import FriendCollection from './FriendCollection';
import FriendSupportDetails from './FriendSupportDetails';
import SharedFriendCard from './SharedFriendCard';
import { assistantCatalogue } from '@/lib/account/portraits';
import type { FriendOperator, FriendSkin } from '@/lib/account/friendCatalogue';
import { useReleaseTable } from '@/lib/content/context';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { playerSupportUnits } from '@/lib/community/supportUnits';
import { useSharedFriend } from '@/lib/friends/useSharedFriends';
import type { SharedFriend } from '@/lib/friends/sharedProfile';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useNoticeText } from '@/components/community/notice';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { FRIENDS_TEXT } from './strings';
import { friendsSaid } from './friendsNotice';
import styles from './Friends.module.css';

export function SharedProfileContent({record,operators,skins,standalone=false}:{record:SharedFriend;operators:FriendOperator[];skins:FriendSkin[];standalone?:boolean}) {
  const map=useReleaseTable<GameAccountMap>('game-account-map'),text=useSiteText(FRIENDS_TEXT);
  const [view,setView]=useState<'profile'|'operators'|'skins'>(standalone?'profile':'operators'),[supportsOpen,setSupportsOpen]=useState(false);
  const closeSupports=useCallback(()=>setSupportsOpen(false),[]);
  const {outfitArt,outfitNames}=useMemo(()=>assistantCatalogue(map,skins),[map,skins]);
  const shared=record.profile;
  const floor=useHeightFloor(record.player.id);
  const tabId=standalone?'shared-account-content':'shared-profile-content';
  const tabs=shared&&<AccountContentTabs id={tabId} label={text('profile.tabs')} sticky={standalone} value={view} onChange={setView} options={[
    {value:'profile',label:text('profile.tabProfile')}, {value:'operators',label:text('profile.tabOperators')}, {value:'skins',label:text('profile.tabSkins')},
  ]} />;
  return <>
    {shared?<>
      {tabs}
      <div ref={standalone?floor.ref:undefined} {...tabPanelProps(tabId,view)} className="account-tab-content">
        {view==='profile'?<section className="op-section">
          <ProfileCard account={shared.account} map={map} outfits={shared.account.skins.length} outfitArt={outfitArt} outfitNames={outfitNames} onOperators={()=>setView('operators')} onSkins={()=>setView('skins')} />
          <p className="hint">{standalone?text('profile.selfReported'):withSlots(text('profile.selfReportedImported',{date:slot('date')}),{date:<time dateTime={shared.account.importedAt}>{new Date(shared.account.importedAt).toLocaleDateString()}</time>})}</p>
        </section>:<FriendCollection key={view} friend={shared} operators={operators} skins={skins} view={view} onClose={()=>{}} inline />}
        {standalone&&floor.spacer}
      </div>
    </>:<>
      <p>{record.supportsShared?text('profile.supportsOnly'):text('profile.basicOnly')}</p>
      <SharedFriendCard summary={record} map={map} operators={operators} onOpen={()=>setSupportsOpen(true)} actions={record.supportsShared&&<button type="button" className="btn-sm" onClick={()=>setSupportsOpen(true)}>{text('profile.viewSupports')}</button>} />
    </>}
    {supportsOpen&&<FriendSupportDetails name={record.player.friendTag} units={playerSupportUnits(record.player,operators)} map={map} operators={operators} onClose={closeSupports} />}
  </>;
}

export default function SharedProfileDialog({id,operators,skins,onClose}:{id:string;operators:FriendOperator[];skins:FriendSkin[];onClose:()=>void}) {
  const {record,error,retry}=useSharedFriend(id),text=useSiteText(FRIENDS_TEXT),say=useNoticeText(FRIENDS_TEXT);
  return <ImportDialog title={record?text('profile.titleNamed',{tag:record.player.friendTag}):text('profile.title')} onClose={onClose} className={styles.profileDialog}>
    {record?<SharedProfileContent record={record} operators={operators} skins={skins} />:error?<p role="alert">{say(friendsSaid(error))} <button className="btn-sm" type="button" onClick={retry}>{text('profile.retry')}</button></p>:<p role="status">{text('profile.checking')}</p>}
  </ImportDialog>;
}
