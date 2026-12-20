import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import StatePanel from '@/components/ui/StatePanel';
import PageMeta from '@/components/layout/PageMeta';
import { SharedProfileContent } from '@/components/friends/SharedProfile';
import { useSharedFriend, useSharedFriends } from '@/lib/friends/useSharedFriends';
import { isFriendLinkId } from '@/lib/friends/sharedProfile';
import { friendOperators, type FriendOperator, type FriendSkin } from '@/lib/account/friendCatalogue';
import { packAccountPage, restoreAccountPage } from '@/lib/account/accountPageData';
import { withFriendDynamicArt } from '@/lib/skins/dynamicArtFallback';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import { DATA_DIALOG_TABLES, fillAccountMap } from '@/lib/content/dataDialogTables';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useNoticeText } from '@/components/community/notice';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { FRIENDS_TEXT } from '@/components/friends/strings';
import { friendsNotice, friendsSaid, type FriendsNotice } from '@/components/friends/friendsNotice';

interface Props {operators?:FriendOperator[];skins:FriendSkin[]}
export default function PublicFriendPage({operators,skins}:Props) {
  const router=useRouter(),map=useReleaseTable<GameAccountMap>('game-account-map');
  // On the bare URL the router is already ready during hydration. Match the static
  // checking state first, then show the empty panel once the query is settled.
  const [queryReady,setQueryReady]=useState(false);
  useEffect(()=>{setQueryReady(router.isReady);},[router.isReady]);
  const id=router.isReady&&typeof router.query.id==='string'?router.query.id:null;
  const catalogue=useMemo(()=>operators??friendOperators(map,[]),[operators,map]);
  const {record,error,retry}=useSharedFriend(id,true),friends=useSharedFriends(false);
  const [message,setMessage]=useState<FriendsNotice|null>(null);
  const text=useSiteText(FRIENDS_TEXT),say=useNoticeText(FRIENDS_TEXT);
  const empty=!error&&queryReady&&!isFriendLinkId(id);
  const importedAt=record?.profile?.account.importedAt;
  return <>
    <PageMeta title={record?text('profile.titleNamed',{tag:record.player.friendTag}):text('profile.title')} description={text('page.description')} path="/friends/profile" noindex />
    <PageHeader eyebrow={text('page.eyebrow')} title={record?.player.friendTag??text('profile.title')} sub={importedAt&&<>{withSlots(text('page.imported',{date:slot('date')}),{date:<time dateTime={importedAt}>{new Date(importedAt).toLocaleDateString(undefined,{dateStyle:'medium'})}</time>})}</>}
      actions={<><Link prefetch={false} className="btn btn-sm" href="/account?panel=following">{text('page.following')}</Link>
        {record?.followingAllowed&&id&&<button type="button" className="btn-sm" disabled={friends.ids.includes(id)} onClick={()=>{try{friends.add(id);setMessage({key:'page.followed'});}catch(reason){setMessage(friendsNotice(reason,'find.followFailed'));}}}>{friends.ids.includes(id)?text('page.following'):text('page.follow')}</button>}
      </>} />
    <main>
      {record?<SharedProfileContent record={record} operators={catalogue} skins={skins} standalone />:
        <StatePanel title={text(error?'page.unavailable':empty?'page.chooseTitle':'profile.title')} role={error?'alert':empty?undefined:'status'}
          actions={<>{error&&<button type="button" className="btn-sm" onClick={retry}>{text('profile.retry')}</button>}<Link prefetch={false} className="btn btn-sm" href="/account?panel=following">{text('profile.openFollowing')}</Link></>}>
          {error?say(friendsSaid(error)):text(empty?'page.choose':'profile.checking')}
        </StatePanel>}
      {message&&<p role="status">{say(message)}</p>}
    </main>
  </>;
}
PublicFriendPage.restorePageProps = restoreAccountPage;

export const getStaticProps=withPageTransport(withContentPage<Props>('/friends/profile',async()=>{
  const {accountCatalogue}=await import('@/lib/community/catalogues');
  return {props:await withFriendDynamicArt(await accountCatalogue())};
},{
  bundledWhenUnpublished:true,
  tables:{'game-account-map':DATA_DIALOG_TABLES['game-account-map']},
  finalize:async props=>withFriendDynamicArt(await fillAccountMap(props,'profile')),
}),packAccountPage);
