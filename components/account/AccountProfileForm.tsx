import { useEffect, useState, type FormEvent } from 'react';
import { usePageEdition } from '@/lib/edition/pageEdition';
import { useAccount } from '@/lib/account/accountStore';
import { normalizeUsername, type AccountProfile } from '@/lib/cloud-account/profile';
import { COMMON_TEXT } from '@/components/ui/strings';
import InfoPopover from '@/components/ui/InfoPopover';
import styles from './CloudAccountPanel.module.css';
import { useNoticeText } from '@/components/community/notice';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_TEXT } from './strings';
import { accountNotice, type AccountNotice } from './accountNotice';

export default function AccountProfileForm({ owner, profile, onSaved, onCancel, gameSync = false, paused = false, id = 'setup', onboarding = false, onSwitchAccount, busy = false }: {
  owner: string; profile: AccountProfile | null; onSaved: () => Promise<void>; onCancel?: () => void; gameSync?: boolean; paused?: boolean; id?: string; onboarding?: boolean; onSwitchAccount?: () => void; busy?: boolean;
}) {
  const account = useAccount();
  const arknights = usePageEdition() === 'arknights';
  const imported = arknights ? account : null;
  const text = useSiteText(ACCOUNT_TEXT), common = useSiteText(COMMON_TEXT), notice = useNoticeText(ACCOUNT_TEXT);
  const friendTag = imported?.doctor ?? profile?.friendTag ?? '';
  const friendServer = imported?.doctor ? imported.server : profile?.friendServer ?? null;
  const [username, setUsername] = useState(profile?.username ?? '');
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [hint, setHint] = useState<AccountNotice | null>(null), [error, setError] = useState<AccountNotice | null>(null), [saving, setSaving] = useState(false);
  useEffect(() => {
    setHint(null);
    if (profile && username === profile.username) { setAvailability('available'); return; }
    if (!username) { setAvailability('idle'); return; }
    try { normalizeUsername(username); }
    catch (error) { setAvailability('invalid'); setHint(accountNotice(error, 'profile.checkFailed')); return; }
    setAvailability('checking');
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/account-profile?username=${encodeURIComponent(username)}`, { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setAvailability(result.available ? 'available' : 'taken');
        setHint({ key: result.available ? 'profile.available' : 'profile.taken' });
      } catch (error) {
        if (!controller.signal.aborted) { setAvailability('invalid'); setHint(accountNotice(error, 'profile.checkFailed')); }
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [username, profile]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || busy || availability !== 'available') return;
    setSaving(true); setError(null);
    try {
      const response = await fetch('/api/account-profile', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner, username, friendTag, friendServer }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onSaved();
    } catch (error) { setError(accountNotice(error, 'profile.saveFailed')); }
    finally { setSaving(false); }
  }
  return <form className={styles.form} onSubmit={event => void submit(event)}>
    {!profile && <><h3>{text('profile.chooseTitle')}</h3><p>{text(onboarding ? 'profile.chooseOnboarding' : 'profile.choose')}</p></>}
    {profile && <p>{text('profile.yourName')}</p>}
    <div className={styles.choiceHeading}><label htmlFor={`${id}-username`}>{text('profile.username')}</label>
      <InfoPopover label={text('profile.rulesLabel')}><p>{text('profile.rules1')}</p><p>{text('profile.rules2')}</p></InfoPopover>
    </div>
    <input type="text" id={`${id}-username`} autoComplete="username" value={username} maxLength={80} required disabled={saving || busy}
      placeholder={text('profile.placeholder')} aria-describedby={`${id}-availability`}
      aria-invalid={availability === 'taken' || availability === 'invalid'} onChange={event => { setUsername(event.target.value); setError(null); }} />
    <p id={`${id}-availability`} className={`hint ${styles.availability}`} role="status">{availability === 'checking' ? text('profile.checking') : notice(hint)}</p>
    {imported?.doctor && username !== imported.doctor && <div className={styles.suggestion}>
      <button type="button" className="ghost btn-sm" disabled={saving || busy} onClick={() => setUsername(imported.doctor!)}>{text('profile.useGameName', { name: imported.doctor })}</button>
    </div>}
    {arknights && !onboarding && <div className={styles.welcome}>
      <div className={styles.choiceHeading}><span>{text('profile.friendTag')}</span><InfoPopover label={text('profile.friendTagLabel')}><p>{text('profile.friendTag1')}</p><p>{text('profile.friendTag2')}</p></InfoPopover></div>
      <p>{friendTag && friendServer ? withSlots(text('profile.friendTagValue', { tag: slot('tag'), server: common(`server.${friendServer}`) }), { tag: <strong>{friendTag}</strong> }) : text('profile.noFriendTag')}</p>
    </div>}
    {!profile && !onboarding && <p className="hint">{text(paused ? 'profile.paused' : gameSync ? 'profile.choicesKept' : 'profile.defaults')}</p>}
    {!profile && onboarding && <p className="hint">{text(paused ? 'profile.pausedOnboarding' : 'profile.nothingYet')}</p>}
    {error && <p role="alert" className="notice notice-danger">{notice(error)}</p>}
    <div className={styles.actions}><button type="submit" className="primary btn-sm" disabled={saving || busy || availability !== 'available'}>
      {text(saving ? 'profile.saving' : profile ? 'profile.save' : onboarding ? 'profile.continue' : 'profile.finish')}</button>
      {onSwitchAccount && <button type="button" className="ghost btn-sm" disabled={saving || busy} onClick={onSwitchAccount}>{text(busy ? 'profile.signingOut' : 'profile.otherAccount')}</button>}
      {onCancel && <button type="button" className="ghost btn-sm" disabled={saving || busy} onClick={onCancel}>{text(onboarding ? 'profile.notNow' : 'profile.signOut')}</button>}</div>
  </form>;
}
