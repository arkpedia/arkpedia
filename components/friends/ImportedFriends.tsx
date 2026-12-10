import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataLink from '@/components/account/DataLink';
import ProfileCard from '@/components/account/ProfileCard';
import ImportDialog from '@/components/account/ImportDialog';
import InfoPopover from '@/components/ui/InfoPopover';
import { ICONS } from '@/components/layout/NavIcons';
import FriendCollection from '@/components/friends/FriendCollection';
import FindFriends from '@/components/friends/FindFriends';
import ProfileLink from '@/components/friends/ProfileLink';
import SharedFriendCard from '@/components/friends/SharedFriendCard';
import SharedProfileDialog from '@/components/friends/SharedProfile';
import { useSharedFriends } from '@/lib/friends/useSharedFriends';
import { FRIEND_LINKS_KEY, parseFriendLinks } from '@/lib/friends/sharedProfile';
import FriendCard, { FriendSupports } from '@/components/friends/FriendCard';
import { useReleaseTable } from '@/lib/content/context';
import { useAccount, useOtherAccounts } from '@/lib/account/accountStore';
import { readRoster } from '@/lib/planner/roster';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { assistantCatalogue, avatarSources, profileArtPath } from '@/lib/account/portraits';
import { FRIEND_STORAGE_KEY, FRIENDS_STORAGE_KEY, friendKey, friendFilename, makeFriendFile, parseFriendFile, shareableRoster, type FriendFile } from '@/lib/account/friendFile';
import type { FriendOperator, FriendSkin } from '@/lib/account/friendCatalogue';
import { MAX_IMPORT_BYTES } from '@/lib/planner/untrusted';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import { NoticeError, useNoticeText } from '@/components/community/notice';
import { FRIENDS_TEXT } from '@/components/friends/strings';
import { friendsNotice, friendsSaid, type FriendsNotice } from '@/components/friends/friendsNotice';
import styles from '@/components/friends/Friends.module.css';

interface Props { operators: FriendOperator[]; skins: FriendSkin[] }

export default function ImportedFriends({ operators, skins }: Props) {
  const shared = useSharedFriends();
  const text = useSiteText(FRIENDS_TEXT), common = useSiteText(COMMON_TEXT), say = useNoticeText(FRIENDS_TEXT);
  const [directoryOpen,setDirectoryOpen] = useState(false);
  const [sharedId,setSharedId] = useState<string|null>(null);
  const closeDirectory = useCallback(()=>setDirectoryOpen(false),[]);
  const closeShared = useCallback(()=>setSharedId(null),[]);
  const account = useAccount();
  const others = useOtherAccounts();
  const map = useReleaseTable<GameAccountMap>('game-account-map');
  const input = useRef<HTMLInputElement>(null);
  const importGeneration = useRef(0);
  const [friends, setFriends] = useState<FriendFile[]>([]);
  const [friend, setFriend] = useState<FriendFile | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const [view, setView] = useState<'operators' | 'skins' | null>(null);
  const closeCollection = useCallback(() => { setView(null); setProfileOpen(false); requestAnimationFrame(() => opener.current?.focus({ preventScroll: true })); }, []);
  const [message, setMessage] = useState<FriendsNotice | null>(null);
  const [error, setError] = useState(false);
  const announce = useCallback((notice:FriendsNotice|null,failed=false)=>{setMessage(notice);setError(failed);},[]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(FRIENDS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.version === 1 && Array.isArray(parsed.friends)) {
        const loaded: FriendFile[] = [];
        for (const entry of parsed.friends.slice(0, 50)) { try { loaded.push(parseFriendFile(JSON.stringify(entry))); } catch { /* Keep other valid friends. */ } }
        setFriends(loaded);
      } else {
        const legacy = localStorage.getItem(FRIEND_STORAGE_KEY);
        if (legacy) setFriends([parseFriendFile(legacy)]);
      }
    } catch { /* Damaged records can be replaced by importing again. */ }
  }, []);
  const { outfitArt, outfitNames } = useMemo(() => assistantCatalogue(map, skins), [map, skins]);

  function exportAccount() {
    if (!account) return;
    try {
      const shared = makeFriendFile(account, shareableRoster(account, Object.values(others), readRoster()));
      const url = URL.createObjectURL(new Blob([JSON.stringify(shared)], {type:'application/json'}));
      const link = document.createElement('a'); link.href = url; link.download = friendFilename(account); link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError(false); setMessage({ key: 'status.exported' });
    } catch (reason) { setError(true); setMessage(friendsNotice(reason, 'status.exportFailed')); }
  }

  async function importFriend(file: File | undefined) {
    if (!file) return;
    const generation = ++importGeneration.current;
    setError(false); setMessage({ key: 'status.reading' });
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new NoticeError<'status.tooLarge'>({ key: 'status.tooLarge' });
      const shared = parseFriendFile(await file.text());
      if (generation !== importGeneration.current) return;
      const next = [...friends.filter(entry => friendKey(entry) !== friendKey(shared)), shared];
      let linkedCount=0;try{linkedCount=parseFriendLinks(localStorage.getItem(FRIEND_LINKS_KEY)).length;}catch{/* Manual imports still work in this tab when storage is blocked. */}
      if (next.length + linkedCount > 50) throw new NoticeError<'status.tooMany'>({ key: 'status.tooMany' });
      const saved = JSON.stringify({ version: 1, friends: next });
      if (saved.length > MAX_IMPORT_BYTES) throw new NoticeError<'status.listTooLarge'>({ key: 'status.listTooLarge' });
      setFriends(next); setFriend(null); setView(null); setProfileOpen(false);
      let persisted = true;
      // The list is the one record; the single-friend key before it is read only to migrate.
      try { localStorage.setItem(FRIENDS_STORAGE_KEY, saved); } catch { persisted = false; }
      const doctor = shared.account.doctor;
      setMessage(doctor != null ? { key: persisted ? 'status.imported' : 'status.importedTabOnly', params: { name: doctor } } : { key: persisted ? 'status.importedProfile' : 'status.importedProfileTabOnly' });
    } catch (reason) {
      if (generation !== importGeneration.current) return;
      setError(true); setMessage(reason instanceof NoticeError ? reason.notice as FriendsNotice : friendsNotice(reason, 'status.readFailed'));
    }
  }

  return <>
    <div className={`${styles.actions} ${styles.toolbar}`}>
      <div className={styles.toolbarGroup}>
        <button type="button" className="primary btn-sm" aria-haspopup="dialog" onClick={()=>setDirectoryOpen(true)}>{text('following.find')}</button>
        <ProfileLink onMessage={announce} />
      </div>
      <div className={`${styles.toolbarGroup} ${styles.toolbarSecondary}`}>
        <button type="button" className="btn-sm ghost" onClick={() => input.current?.click()}>{text('following.import')}</button>
        <button type="button" className="btn-sm ghost" disabled={!account} onClick={exportAccount} title={!account ? text('following.exportNeedsAccount') : undefined}>{text('following.export')}</button>
        <InfoPopover label={text('following.aboutLabel')}>
          <p>{text('following.about1')}</p>
          <p>{text('following.about2')}</p>
          <p>{text('following.about3')}</p>
          {!account && <><p>{text('following.aboutNoAccount')}</p><DataLink /></>}
        </InfoPopover>
      </div>
    </div>
      <input ref={input} className={styles.file} type="file" accept=".json,application/json" aria-label={text('following.file')} onChange={event => {
        void importFriend(event.currentTarget.files?.[0]); event.currentTarget.value = '';
      }} />
      {message && <p className={`${styles.status} ${error ? 'notice notice-danger' : 'notice'}`} role={error ? 'alert' : 'status'}>{say(message)}</p>}
      {shared.error&&<div className={`notice notice-danger ${styles.errorRow}`} role="alert"><span>{say(friendsSaid(shared.error))}</span><button type="button" className="btn-sm ghost" onClick={shared.retry}>{text('following.retry')}</button></div>}
      {!!shared.ids.length&&<section className="op-section" aria-labelledby="followed-profiles-heading">
        <h2 id="followed-profiles-heading">{text('following.followed')} <span className="hint">{shared.ids.length}</span></h2>
        <div className={styles.friendList}>{shared.ids.map(id=>{
          const summary=shared.profiles.get(id);
          const remove=()=>{try{shared.remove(id);announce({key:'status.unfollowed'});}catch{announce({key:'status.saveFailed'},true);}};
          return summary?<SharedFriendCard key={id} summary={summary} map={map} operators={operators} onOpen={()=>setSharedId(id)} actions={<><button type="button" className="ghost btn-sm" aria-haspopup="dialog" disabled={shared.checking} onClick={()=>setSharedId(id)}>{text('following.view')}</button><button type="button" className="btn-sm ghost" onClick={remove}>{text('following.unfollow')}</button></>} />:<div key={id} className={`panel ${styles.unavailableRow}`}><p className="hint">{shared.checking?text('following.checking'):text('following.unavailable')}</p><button type="button" className="btn-sm ghost" onClick={remove}>{text('following.unfollow')}</button></div>;
        })}</div>
      </section>}
      {friends.length ? <section className="op-section" aria-labelledby="imported-profiles-heading">
        <h2 id="imported-profiles-heading">{text('following.imported')} <span className="hint">{friends.length}</span></h2>
        <div className={styles.friendList}>
        {friends.map(entry => {
          const show = (kind: 'profile' | 'operators' | 'skins', trigger: HTMLElement) => { opener.current = trigger; setFriend(entry); setProfileOpen(kind === 'profile'); setView(kind === 'profile' ? null : kind); };
          const name = entry.account.doctor ?? text('player');
          const card = entry.account.profile?.nameCard ?? 'nc_rhodes_default';
          const variants = map.nameCardVariants?.[card];
          const strip = `${card}-strip${variants ? `-${Math.min(entry.account.profile?.nameCardVariant ?? 0, variants - 1)}` : ''}`;
          return <FriendCard key={friendKey(entry)} name={name} background={profileArtPath('profile-namecards', strip)} avatar={avatarSources(entry.account.profile ?? {}, map.chars, outfitNames)[0]}
            onProfile={trigger=>show('profile',trigger)} metadata={<><span className="hint">{entry.account.profile?.level != null ? text('card.level', { server: common(`server.${entry.account.server}`), level: entry.account.profile.level }) : common(`server.${entry.account.server}`)}</span><span className="hint">{text('card.counts', { operators: entry.account.operators.length, skins: entry.account.skins.length })}</span></>}
            supports={<FriendSupports units={entry.account.profile?.supports??[]} map={map} />}
            actions={<>
              <button type="button" className="ghost btn-sm" aria-label={text('following.showOperators', { name })} aria-haspopup="dialog" onClick={event => show('operators', event.currentTarget)}><span className="site-nav-icon" aria-hidden="true">{ICONS.roster}</span>{text('following.operators')}</button>
              <button type="button" className="ghost btn-sm" aria-label={text('following.showSkins', { name })} aria-haspopup="dialog" onClick={event => show('skins', event.currentTarget)}><span className="site-nav-icon" aria-hidden="true">{ICONS.skins}</span>{text('following.skins')}</button>
            </>} />;
        })}
        </div>
      </section> : !shared.ids.length&&<section className={`panel ${styles.empty}`} aria-labelledby="following-empty-heading">
        <div className={styles.emptyHead}>
          <p className={styles.stateEyebrow}>{text('following.emptyEyebrow')}</p>
          <h2 id="following-empty-heading" className="entity-title entity-title-sm">{text('following.emptyTitle')}</h2>
          <p className={styles.stateBody}>{text('following.emptyBody')}</p>
        </div>
        <div className={styles.emptyPaths}>
          <div className={styles.emptyPath}>
            <p className="label-tag">{text('following.pathDirectory')}</p>
            <p className="hint">{text('following.pathDirectoryBody')}</p>
          </div>
          <div className={styles.emptyPath}>
            <p className="label-tag">{text('following.pathFile')}</p>
            <p className="hint">{text('following.pathFileBody')}</p>
          </div>
        </div>
      </section>}
    {directoryOpen&&<FindFriends operators={operators} saved={shared.ids} onAdd={shared.add} onOpen={setSharedId} onClose={closeDirectory} />}
    {sharedId&&<SharedProfileDialog key={sharedId} id={sharedId} operators={operators} skins={skins} onClose={closeShared} />}
    {friend && profileOpen && <ImportDialog title={text('following.profileTitle', { name: friend.account.doctor ?? text('player') })} className={styles.profileDialog} onClose={closeCollection}>
      <div className={styles.profile}><ProfileCard account={friend.account} map={map} outfits={friend.account.skins.length} outfitArt={outfitArt} outfitNames={outfitNames} onOperators={() => { setProfileOpen(false); setView('operators'); }} onSkins={() => { setProfileOpen(false); setView('skins'); }} /></div>
      <div className={styles.dialogFoot}>
        <button type="button" className="danger btn-sm" onClick={() => {
          const next = friends.filter(entry => friendKey(entry) !== friendKey(friend));
          try { localStorage.setItem(FRIENDS_STORAGE_KEY, JSON.stringify({ version: 1, friends: next })); setFriends(next); closeCollection(); }
          catch { setError(true); setMessage({ key: 'status.saveFailed' }); }
        }}>{text('following.remove')}</button>
      </div>
    </ImportDialog>}
    {friend && view && <FriendCollection key={view} friend={friend} operators={operators} skins={skins} view={view} onClose={closeCollection} />}
  </>;
}

