import { useEffect, useMemo, useState } from 'react';
import type { GetStaticProps } from 'next';
import { useRouter } from 'next/router';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import PageMeta from '@/components/layout/PageMeta';
import { SharedProfileContent } from '@/components/friends/SharedProfile';
import { useSharedFriend, useSharedFriends } from '@/lib/friends/useSharedFriends';
import { isFriendLinkId } from '@/lib/friends/sharedProfile';
import { friendOperators, type FriendOperator, type FriendSkin } from '@/lib/account/friendCatalogue';
import { withFriendDynamicArt } from '@/lib/skins/dynamicArtFallback';
import { withContentPage } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import { DATA_DIALOG_TABLES, fillAccountMap } from '@/lib/content/dataDialogTables';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import styles from '@/components/friends/Friends.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useNoticeText } from '@/components/community/notice';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { FRIENDS_TEXT } from '@/components/friends/strings';
import { friendsNotice, friendsSaid, type FriendsNotice } from '@/components/friends/friendsNotice';

interface Props {operators?:FriendOperator[];skins:FriendSkin[]}
export default function PublicFriendPage({operators,skins}:Props) {
  const router=useRouter(),map=useReleaseTable<GameAccountMap>('game-account-map');
  const [mounted,setMounted]=useState(false);
  useEffect(()=>{setMounted(true);},[]);
  const ready=mounted&&router.isReady;
  const id=ready&&typeof router.query.id==='string'?router.query.id:null;
  const catalogue=useMemo(()=>operators??friendOperators(map,[]),[operators,map]);
  const {record,error,retry}=useSharedFriend(id,true),friends=useSharedFriends(false);
  const [message,setMessage]=useState<FriendsNotice|null>(null);
  const text=useSiteText(FRIENDS_TEXT),say=useNoticeText(FRIENDS_TEXT);
  const importedAt=record?.profile?.account.importedAt;
  const isFollowing=!!id&&friends.ids.includes(id);
  return <>
    <PageMeta title={record?text('profile.titleNamed',{tag:record.player.friendTag}):text('profile.title')} description={text('page.description')} path="/friends/profile" noindex />
    <PageHeader
      eyebrow={<>{withSlots(text('profile.eyebrow',{following:slot('following')}),{following:<Link prefetch={false} href="/account?panel=following">{text('page.following')}</Link>})}</>}
      title={record?.player.friendTag??text('profile.title')}
      sub={importedAt?<>{withSlots(text('page.imported',{date:slot('date')}),{date:<time dateTime={importedAt}>{new Date(importedAt).toLocaleDateString(undefined,{dateStyle:'medium'})}</time>})}</>:text('profile.subEmpty')}
      actions={<><Link className="btn btn-sm ghost" href="/account?panel=following">{text('page.following')}</Link>
        {record?.followingAllowed&&id&&<button type="button" className="btn-sm" disabled={isFollowing} onClick={()=>{try{friends.add(id);setMessage({key:'page.followed'});}catch(reason){setMessage(friendsNotice(reason,'find.followFailed'));}}}>{isFollowing?text('page.following'):text('page.follow')}</button>}
      </>}
    />
    <main>
      {record?<SharedProfileContent record={record} operators={catalogue} skins={skins} standalone />:error?(
        <section className={`panel ${styles.statePanel}`} aria-labelledby="shared-profile-error">
          <p className={styles.stateEyebrow}>{text('profile.state.unavailable')}</p>
          <h2 id="shared-profile-error" className="entity-title entity-title-sm">{text('page.unavailable')}</h2>
          <p role="alert" className={styles.stateBody}>{say(friendsSaid(error))}</p>
          <div className={styles.stateActions}>
            <button type="button" className="btn-sm primary" onClick={retry}>{text('profile.retry')}</button>
            <Link className="btn btn-sm ghost" href="/account?panel=following">{text('profile.openFollowing')}</Link>
          </div>
        </section>
      ):ready&&!isFriendLinkId(id)?(
        <section className={`panel ${styles.statePanel}`} aria-labelledby="shared-profile-empty">
          <p className={styles.stateEyebrow}>{text('profile.state.linkRequired')}</p>
          <h2 id="shared-profile-empty" className="entity-title entity-title-sm">{text('page.chooseTitle')}</h2>
          <p className={styles.stateBody}>{text('profile.chooseBody')}</p>
          <div className={styles.stateActions}>
            <Link className="btn btn-sm primary" href="/account?panel=following">{text('profile.openFollowing')}</Link>
          </div>
        </section>
      ):(
        <section className={`panel ${styles.statePanel}`}>
          <p className={styles.stateEyebrow}>{text('profile.state.loading')}</p>
          <p role="status" className={styles.stateBody}>{text('profile.checking')}</p>
        </section>
      )}
      {message&&<p className={styles.status} role="status">{say(message)}</p>}
    </main>
  </>;
}
export const getStaticProps:GetStaticProps<Props>=withContentPage<Props>('/friends/profile',async()=>{
  const {accountCatalogue}=await import('@/lib/community/catalogues');
  return {props:await withFriendDynamicArt(await accountCatalogue())};
},{bundledWhenUnpublished:true,tables:{'game-account-map':DATA_DIALOG_TABLES['game-account-map']},finalize:async props=>withFriendDynamicArt(await fillAccountMap(props))});
