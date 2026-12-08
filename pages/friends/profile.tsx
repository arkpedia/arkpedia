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

interface Props {operators?:FriendOperator[];skins:FriendSkin[]}
export default function PublicFriendPage({operators,skins}:Props) {
  const router=useRouter(),map=useReleaseTable<GameAccountMap>('game-account-map');
  const [mounted,setMounted]=useState(false);
  useEffect(()=>{setMounted(true);},[]);
  const ready=mounted&&router.isReady;
  const id=ready&&typeof router.query.id==='string'?router.query.id:null;
  const catalogue=useMemo(()=>operators??friendOperators(map,[]),[operators,map]);
  const {record,error,retry}=useSharedFriend(id,true),friends=useSharedFriends(false);
  const [message,setMessage]=useState('');
  const importedAt=record?.profile?.account.importedAt;
  const isFollowing=!!id&&friends.ids.includes(id);
  return <>
    <PageMeta title={record?`${record.player.friendTag} · Shared profile`:'Shared profile'} description="An explicitly shared Arknights profile, collection and recorded builds." path="/friends/profile" noindex />
    <PageHeader
      eyebrow={<>{'Rhodes Island // '}<Link prefetch={false} href="/account?panel=following">Following</Link>{' // Shared Profile'}</>}
      title={record?.player.friendTag??'Shared profile'}
      sub={importedAt?<>Last imported <time dateTime={importedAt}>{new Date(importedAt).toLocaleDateString('en-US',{dateStyle:'medium'})}</time></>:'Inspect an explicitly shared Arknights roster, builds, and outfit collection.'}
      actions={<><Link className="btn btn-sm ghost" href="/account?panel=following">Following</Link>
        {record?.followingAllowed&&id&&<button type="button" className="btn-sm" disabled={isFollowing} onClick={()=>{try{friends.add(id);setMessage('Following this player in this browser.');}catch(reason){setMessage(reason instanceof Error?reason.message:'This browser could not follow this player.');}}}>{isFollowing?'Following':'Follow'}</button>}
      </>}
    />
    <main>
      {record?<SharedProfileContent record={record} operators={catalogue} skins={skins} standalone />:error?(
        <section className={`panel ${styles.statePanel}`} aria-labelledby="shared-profile-error">
          <p className={styles.stateEyebrow}>Shared profile // unavailable</p>
          <h2 id="shared-profile-error" className="entity-title entity-title-sm">Profile unavailable</h2>
          <p role="alert" className={styles.stateBody}>{error}</p>
          <div className={styles.stateActions}>
            <button type="button" className="btn-sm primary" onClick={retry}>Retry</button>
            <Link className="btn btn-sm ghost" href="/account?panel=following">Open Following</Link>
          </div>
        </section>
      ):ready&&!isFriendLinkId(id)?(
        <section className={`panel ${styles.statePanel}`} aria-labelledby="shared-profile-empty">
          <p className={styles.stateEyebrow}>Shared profile // link required</p>
          <h2 id="shared-profile-empty" className="entity-title entity-title-sm">Choose a shared profile link</h2>
          <p className={styles.stateBody}>Open a profile link shared by another Doctor, or browse opted-in players from your Following directory.</p>
          <div className={styles.stateActions}>
            <Link className="btn btn-sm primary" href="/account?panel=following">Open Following</Link>
          </div>
        </section>
      ):(
        <section className={`panel ${styles.statePanel}`}>
          <p className={styles.stateEyebrow}>Shared profile // loading</p>
          <p role="status" className={styles.stateBody}>Checking shared profile…</p>
        </section>
      )}
      {message&&<p className={styles.status} role="status">{message}</p>}
    </main>
  </>;
}
export const getStaticProps:GetStaticProps<Props>=withContentPage<Props>('/friends/profile',async()=>{
  const {accountCatalogue}=await import('@/lib/community/catalogues');
  return {props:await withFriendDynamicArt(await accountCatalogue())};
},{bundledWhenUnpublished:true,tables:{'game-account-map':DATA_DIALOG_TABLES['game-account-map']},finalize:async props=>withFriendDynamicArt(await fillAccountMap(props))});
