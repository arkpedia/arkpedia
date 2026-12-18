import BetaLabel from '@/components/ui/BetaLabel';
import { useEffect, useRef, useState, useId, Fragment, type ReactNode } from 'react';
import AudioSettings from '@/components/music/AudioSettings';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEditionHref } from '@/lib/edition/pageEdition';
import { accountReturnPath } from '@/lib/cloud-account/navigation';
import { accountClient } from '@/lib/cloud-account/client';
import { nativeAccountAuth, nativeSignIn } from '@/lib/cloud-account/native-client';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { BACKUP_STORES } from '@/lib/account/backup';
import ImportDialog from './ImportDialog';
import InfoPopover from '@/components/ui/InfoPopover';
import AccountProfileForm from './AccountProfileForm';
import CommunitySettings from '@/components/community/CommunitySettings';
import ProviderIcon from './ProviderIcon';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import styles from './CloudAccountPanel.module.css';
import { NoticeError, useNoticeText } from '@/components/community/notice';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_TEXT } from './strings';
import { accountNotice, accountSaid, type AccountKey, type AccountNotice } from './accountNotice';

type Setting = 'community' | 'audio' | 'profile' | 'picture' | 'saving' | 'logins' | 'data';
const settingsTab = (value: Setting) => value === 'community' ? 'saving' : value;
type Confirmation = 'cloud' | 'account' | 'revoke' | 'history' | 'personal' | null;
type Category = 'gameSync' | 'historySync' | 'personalSync';
/** What the reader types to delete an account with no username: a fixed word, not translated. */
const DELETE_WORD = 'DELETE';
/** A sign-in provider's name: a brand, the same in every language. */
const label = (provider: string) => provider === 'google' ? 'Google' : 'Discord';
/** A thrown message of this panel's own. */
const own = (key: AccountKey) => new NoticeError<AccountKey>({ key });
function SaveSummary({ data }: { data: Record<string, unknown> }) {
  const text = useSiteText(ACCOUNT_TEXT);
  const labels = BACKUP_STORES.filter(store => data[store.key] !== undefined).map(store => text(`store.${store.key}` as AccountKey));
  return <p className="hint">{labels.length ? labels.join(text('store.join')) : text('cloud.savedNothing')}</p>;
}

function SaveChoice({ data, message, working, onChoose }: { data: Record<string, unknown>; message: string; working: boolean; onChoose: (source: 'browser' | 'cloud') => void }) {
  const text = useSiteText(ACCOUNT_TEXT);
  return <div className={styles.form}>
        <p>{text('cloud.choiceReplace', { message })}</p>
        <div className={styles.copies}>
          <div><h3>{text('cloud.thisBrowser')}</h3><p className="hint">{text('cloud.thisBrowserKeep')}</p>
            <button type="button" className="ghost btn-sm" disabled={working} onClick={() => onChoose('browser')}>{text('cloud.useBrowser')}</button></div>
          <div><h3>{text('cloud.cloudSave')}</h3><SaveSummary data={data} />
            <button type="button" className="ghost btn-sm" disabled={working} onClick={() => onChoose('cloud')}>{text('cloud.useCloud')}</button></div>
        </div>
        <p className="hint">{text('cloud.choiceHint')}</p>
      </div>;
}

export default function CloudAccountPanel({ onOpenData, hideSettingsButton = false, onOpenSettings, pictureContent, initialSettings, settingsOnly = false, onboarding = false, onSettingsClose }: { onOpenData?: () => void; hideSettingsButton?: boolean; onOpenSettings?: () => void; pictureContent?: ReactNode; initialSettings?: Setting; settingsOnly?: boolean; onboarding?: boolean; onSettingsClose?: () => void }) {
  const sync = useCloudSync(), router = useRouter();
  const headingId = useId();
  const [working, setWorking] = useState(false), [message, setMessage] = useState<AccountNotice | null>(null);
  const text = useSiteText(ACCOUNT_TEXT), notice = useNoticeText(ACCOUNT_TEXT);
  /** What cloud saving last said, in the reader's language. */
  const said = notice(accountSaid(sync.message));
  const [choices, setChoices] = useState({ personalSync: false, historySync: false, gameSync: false });
  const [pendingConsent, setPendingConsent] = useState<Category | null>(null);
  const [reauth, setReauth] = useState(false);
  const [settings, setSettings] = useState<Exclude<Setting, 'community'> | null>(initialSettings ? settingsTab(initialSettings) : null), [confirm, setConfirm] = useState<Confirmation>(null);
  const [typed, setTyped] = useState('');
  const cancel = useRef<HTMLButtonElement>(null);
  const remote = sync.remote;
  useEffect(() => { if (confirm) { setTyped(''); cancel.current?.focus(); } }, [confirm]);
  const userId = remote?.user.id;
  useEffect(() => {
    if (!settingsOnly || onboarding) return;
    if (router.query.confirm === 'delete' && userId) { setSettings('data'); setConfirm('account'); }
    else if (userId && ['profile', 'community', 'saving', 'logins'].includes(String(router.query.settings))) setSettings(settingsTab(router.query.settings as Setting));
  }, [router.query.confirm, router.query.settings, userId, settingsOnly, onboarding]); // A provider return never submits deletion.
  async function act(action: () => Promise<unknown>) {
    if (working) return;
    setWorking(true); setMessage(null);
    try { await action(); }
    catch (error) { setMessage(accountNotice(error, 'notice.requestFailed')); }
    finally { setWorking(false); }
  }
  const pageHref = useEditionHref();
  async function login(provider: 'google' | 'discord', mode: 'sign-in' | 'link' | 'delete' | 'confirm' = 'sign-in') {
    const native = nativeAccountAuth();
    if (native) {
      try {
        let returnPath: string;
        sync.pause();
        try { returnPath = await nativeSignIn(native, provider, mode, router.asPath); }
        finally { await sync.resume(); }
        await router.replace(pageHref(returnPath), undefined, { scroll: false });
      } catch (error) {
        if (error instanceof Error && error.message === 'SESSION_NOT_FRESH') { setReauth(true); throw own('notice.confirmLogin'); }
        throw error;
      }
      return;
    }
    const body = { provider, callbackURL: mode === 'delete' ? pageHref('/account?confirm=delete') : mode === 'link' || mode === 'confirm' ? pageHref('/account?settings=logins') : accountReturnPath(router.asPath), errorCallbackURL: accountReturnPath(router.asPath, true) };
    const result = mode === 'link' ? await accountClient.linkSocial(body) : await accountClient.signIn.social(body);
    if (result.error?.code === 'SESSION_NOT_FRESH') { setReauth(true); throw own('notice.confirmLogin'); }
    if (result.error) throw own('notice.signInFailed');
  }
  async function signOut(keepLoginOpen = false) {
    sync.pause();
    let result;
    try { result = await accountClient.signOut(); } finally { await sync.resume(); }
    if (result.error) throw own('notice.signOutFailed');
    if (keepLoginOpen) setSettings('profile');
    else { setSettings(null); onSettingsClose?.(); }
  }
  function closeSettings() { if (!working) { setSettings(null); setConfirm(null); setMessage(null); onSettingsClose?.(); } }
  if (sync.status === 'unavailable') return null;
  const confirmation = confirm ?? 'account';
  const confirmationTitle = text(`confirm.title.${confirmation}`);
  const providers = remote?.linkedProviders?.map(label) ?? [];
  const welcome = !onboarding && settingsOnly && (!remote?.profile || sync.status === 'choice' || sync.status === 'error');
  const Container = settingsOnly ? Fragment : 'section';
  return <Container {...(settingsOnly ? {} : { className: 'op-section', 'aria-labelledby': headingId, 'aria-busy': working })}>
    {!settingsOnly && <>
    <div className={styles.heading}>
      <h2><span id={headingId}>{text('cloud.title')}</span> <BetaLabel /></h2>
      {remote && !hideSettingsButton && <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={() => onOpenSettings ? onOpenSettings() : setSettings(remote.profile ? 'profile' : 'logins')}>{text('cloud.settings')}</button>}
    </div>
    {router.query.signin === 'failed' && <p role="alert" className="notice notice-danger">{text('cloud.signInFailed')}</p>}
    {sync.status === 'loading' && <p role="status">{text('cloud.checking')}</p>}
    {!remote && sync.status === 'signed-out' && <div className={styles.welcome}><p>{text('cloud.keepAcross')}</p><div className={styles.actions}><button type="button" onClick={onOpenSettings}>{text('cloud.logIn')}</button></div></div>}
    {remote && !remote.profile && <div className={styles.welcome}><p>{text('cloud.finishSetup')}</p><div className={styles.actions}><button type="button" onClick={onOpenSettings}>{text('cloud.continueSetup')}</button></div></div>}
    {remote?.profile && <>
      <div className={styles.identity}><strong>{remote.profile.username}</strong><span className="hint" role="status">{text(sync.status === 'ready' ? (remote.personalSync || remote.historySync || remote.gameSync ? 'cloud.status.autoSave' : 'cloud.status.off') : sync.status === 'paused' ? 'cloud.status.paused' : sync.status === 'choice' ? 'cloud.status.choice' : 'cloud.status.attention')}</span>
      {sync.status === 'ready' && <InfoPopover label={text('cloud.detailsLabel')}><p>{text('cloud.detailsAuto')}</p><p>{text(remote.gameSync ? 'cloud.detailsGameSaved' : 'cloud.detailsGameBrowser')}</p><button type="button" className="ghost btn-sm" disabled={working} title={text('cloud.syncNowHint')} onClick={() => void act(sync.refresh)}>{text('cloud.checkUpdates')}</button></InfoPopover>}
      </div>
      {sync.status === 'paused' && <div className={styles.form}>
        <p>{said}</p><div className={styles.actions}><button type="button" className="primary btn-sm" disabled={working} onClick={() => void act(() => sync.choose('browser'))}>{text('cloud.resume')}</button></div>
      </div>}
      {remote && sync.status === 'choice' && <SaveChoice data={remote.data} message={said} working={working} onChoose={source => void act(() => sync.choose(source))} />}
    </>}
    {sync.status === 'error' && <div className={styles.form}><p role="alert">{said}</p><button type="button" className="ghost btn-sm" disabled={working} onClick={() => void act(sync.refresh)}>{text('cloud.retry')}</button></div>}
    {message && !settings && <p role="alert" className="notice notice-danger">{notice(message)}</p>}

    </>}
    {welcome && <ImportDialog titleSuffix={<BetaLabel />} title={text(!remote ? 'cloud.welcome.logIn' : !remote.profile ? 'cloud.welcome.create' : sync.status === 'choice' ? 'cloud.welcome.choose' : 'cloud.welcome.attention')} onClose={closeSettings}>
      <div className={styles.form}>
        {remote && !remote.profile && <p className="label-tag">{text('cloud.step1')}</p>}
        {sync.status === 'loading' && <p role="status">{text('cloud.checking')}</p>}
        {router.query.signin === 'failed' && <p role="alert" className="notice notice-danger">{text('cloud.signInFailedRetry')}</p>}
    {!remote && sync.status === 'signed-out' && <div className={styles.welcome}>
      <p>{text('cloud.keepMusic')}</p>
      <div className={styles.actions}>{(['google', 'discord'] as const).map(provider => sync.providers.includes(provider) &&
        <button type="button" key={provider} disabled={working} onClick={() => void act(() => login(provider))}><ProviderIcon provider={provider} />{working ? text('cloud.connecting') : text('cloud.continueWith', { provider: label(provider) })}</button>)}</div>
      <p className="hint">{withSlots(text('cloud.oneLogin', { privacy: slot('privacy') }), { privacy: <Link href={pageHref('/privacy')}>{text('cloud.privacy')}</Link> })}</p>
    </div>}
    {remote && !remote.profile && <>
      <AccountProfileForm owner={remote.user.id} profile={null} gameSync={remote.gameSync} paused={remote.paused} onSaved={sync.refresh} onboarding onCancel={closeSettings} busy={working} onSwitchAccount={() => void act(() => signOut(true))} />
    </>}
      {sync.status === 'paused' && <div className={styles.form}>
        <p>{said}</p><div className={styles.actions}><button type="button" className="primary btn-sm" disabled={working} onClick={() => void act(() => sync.choose('browser'))}>{text('cloud.resume')}</button></div>
      </div>}
      {remote && sync.status === 'choice' && <SaveChoice data={remote.data} message={said} working={working} onChoose={source => void act(() => sync.choose(source))} />}
        {sync.status === 'error' && <><p role="alert">{said}</p><button type="button" className="ghost btn-sm" disabled={working} onClick={() => void act(sync.refresh)}>{text('cloud.retry')}</button></>}
        {message && <p role="alert" className="notice notice-danger">{notice(message)}</p>}
        {!remote && <button type="button" className="ghost btn-sm" onClick={closeSettings}>{text('cloud.keepBrowsing')}</button>}
      </div>
    </ImportDialog>}
    {settings && remote && !welcome && <ImportDialog titleSuffix={!confirm && <BetaLabel />} title={confirm ? confirmationTitle : text(onboarding ? 'cloud.chooseWhat' : 'settings.title')} onClose={closeSettings} dismissible={!onboarding}>
      {confirm ? <div className={styles.form}>
        <p>{text(`confirm.body.${confirmation}`)}</p>
        {confirm === 'account' && <><label htmlFor="confirm-account-deletion">{text('confirm.type', { name: remote.profile?.username ?? DELETE_WORD })}</label>
          <input type="text" id="confirm-account-deletion" value={typed} autoComplete="off" onChange={event => setTyped(event.target.value)} />
          <p className="hint">{providers.length > 1 ? text('confirm.recentTwo', { first: providers[0], second: providers.slice(1).join(text('confirm.or')) }) : providers.length ? text('confirm.recent', { provider: providers[0] }) : text('confirm.recentAny')}</p>
          <div className={styles.actions}>{(['google', 'discord'] as const).filter(p => remote.linkedProviders?.includes(p)).map(provider =>
            <button type="button" className="ghost btn-sm" key={provider} disabled={working} onClick={() => void act(() => login(provider, 'delete'))}><ProviderIcon provider={provider} />{text('confirm.with', { provider: label(provider) })}</button>)}</div>
        </>}
        <p className="hint">{text('confirm.backups')}</p>
        <div className={styles.actions}>
          <button type="button" ref={cancel} className="ghost btn-sm" disabled={working} onClick={() => setConfirm(null)}>{text('confirm.cancel')}</button>
          <button type="button" className="danger" disabled={working || (confirm === 'account' && typed !== (remote.profile?.username ?? DELETE_WORD))} onClick={() => void act(async () => {
            if (confirm === 'cloud') { await sync.erase(); setConfirm(null); }
            else if (confirm === 'revoke' || confirm === 'history' || confirm === 'personal') { await sync.consent(false, confirm === 'history' ? 'historySync' : confirm === 'personal' ? 'personalSync' : 'gameSync'); setConfirm(null); }
            else {
              sync.pause();
              let response;
              try { response = await fetch('/api/account-profile', { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ owner: remote.user.id, confirmation: typed }) }); } finally { await sync.resume(); }
              if (!response.ok) { const result = await response.json().catch(() => ({} as { error?: string })); throw result.error != null ? new Error(result.error) : own('notice.deleteFailed'); }
              setSettings(null); setConfirm(null); onSettingsClose?.();
            }
          })}>{working ? text('confirm.working') : text(`confirm.action.${confirmation}`)}</button>
        </div>
      </div> : <>
        {onboarding ? <p className="label-tag">{text('cloud.step2')}</p> : <Tabs label={text('settings.title')} id="account-settings" value={settings} onChange={setSettings} options={[
          { value: 'profile', label: text('settings.tab.profile') }, ...(pictureContent ? [{ value: 'picture' as const, label: text('settings.tab.picture') }] : []),
          { value: 'audio', label: text('settings.tab.audio') }, { value: 'saving', label: text('settings.tab.saving') }, { value: 'logins', label: text('settings.tab.logins') }, { value: 'data', label: text('settings.tab.data') },
        ]} />}
        {!onboarding && <div {...tabPanelProps('account-settings', 'profile')} hidden={settings !== 'profile'} className={styles.settings}>
          <AccountProfileForm id="edit" owner={remote.user.id} profile={remote.profile} onSaved={async () => { await sync.refresh(); setMessage({ key: 'notice.profileSaved' }); }} />
        </div>}
        {settings !== 'profile' && <div {...(onboarding ? {} : tabPanelProps('account-settings', settings))} className={styles.settings}>
          {settings === 'audio' && <AudioSettings />}
          {settings === 'picture' && pictureContent}
          {settings === 'saving' && <div className={styles.form}>
            <div className={styles.choiceHeading}>{!onboarding && <h3>{text('saving.title')}</h3>}<InfoPopover label={text('saving.howLabel')}><p>{text('saving.how1')}</p><p>{text('saving.how2')}</p><p>{text('saving.how3')}</p><p>{text('saving.how4')}</p></InfoPopover></div>{onboarding && <p>{text('saving.onboarding')}</p>}
            {([
              { key: 'personalSync', enabled: remote.personalSync ?? true, confirmation: 'personal' },
              { key: 'historySync', enabled: remote.historySync ?? false, confirmation: 'history' },
              { key: 'gameSync', enabled: remote.gameSync, confirmation: 'revoke' },
            ] as const).map(option => <div key={option.key}>
              <div className={styles.choiceHeading}><label className="check"><input type="checkbox" checked={onboarding ? choices[option.key] : pendingConsent === option.key || option.enabled} disabled={working || (!onboarding && !option.enabled && sync.status !== 'ready' && sync.status !== 'paused')} onChange={event => {
                if (onboarding) { setChoices(previous => ({ ...previous, [option.key]: event.target.checked })); return; }
                if (!event.target.checked) setConfirm(option.confirmation);
                else { setPendingConsent(option.key); void act(async () => { try { await sync.consent(true, option.key); } finally { setPendingConsent(null); } }); }
              }} />{text(`saving.${option.key}.label`)}</label><InfoPopover label={text(`saving.${option.key}.about`)}><p>{text(`saving.${option.key}.description`)}</p><p>{text(`saving.${option.key}.details`)}</p></InfoPopover></div>
            </div>)}
            {remote.paused && <p role="status">{text('saving.paused')}</p>}
            {!onboarding && sync.status !== 'ready' && sync.status !== 'paused' && <p role="status">{text('saving.finishFirst')}</p>}
            {!onboarding && <CommunitySettings />}
            {onboarding && <div className={styles.actions}><button type="button" className="primary btn-sm" disabled={working} onClick={() => void act(async () => { if (await sync.reviewChoices(choices)) onSettingsClose?.(); })}>{text(working ? 'saving.saving' : 'saving.save')}</button></div>}
          </div>}
          {settings === 'logins' && <div className={styles.form}>
            <h3>{text('logins.title')}</h3><p>{text('logins.about')}</p>
            {(['google', 'discord'] as const).filter(p => sync.providers.includes(p)).map(provider => <div className={styles.provider} key={provider}>
              <span className={styles.providerIdentity}><ProviderIcon provider={provider} /><span><strong>{label(provider)}</strong><span className="hint">{text(remote.linkedProviders?.includes(provider) ? 'logins.connected' : 'logins.notLinked')}</span></span></span>
              {remote.linkedProviders?.includes(provider) ? <button type="button" className="ghost btn-sm" disabled={working || remote.linkedProviders.length < 2} onClick={() => void act(async () => {
                const account = remote.linkedAccounts.find(a => a.providerId === provider);
                if (!account) throw own('notice.refreshFirst');
                const result = await accountClient.unlinkAccount({ accountId: account.id });
                if (result.error) { setReauth(true); throw own('notice.unlinkFailed'); }
                await sync.refresh();
              })}>{text('logins.unlink', { provider: label(provider) })}</button> : <button type="button" className="ghost btn-sm" disabled={working} onClick={() => void act(() => login(provider, 'link'))}>{text('logins.link', { provider: label(provider) })}</button>}
            </div>)}
            {reauth && <div className={styles.actions}>{(['google', 'discord'] as const).filter(p => remote.linkedProviders?.includes(p)).map(provider =>
              <button type="button" className="ghost btn-sm" key={provider} disabled={working} onClick={() => void act(() => login(provider, 'confirm'))}><ProviderIcon provider={provider} />{text('confirm.with', { provider: label(provider) })}</button>)}</div>}
            <p className="hint">{text('logins.keepOne')}</p>
            <div className={styles.actions}><button type="button" className="ghost btn-sm" disabled={working} onClick={() => void act(() => signOut())}>{text('logins.signOut')}</button>
              <button type="button" className="ghost btn-sm" disabled={working} onClick={() => void act(async () => {
                const result = await accountClient.revokeOtherSessions();
                if (result.error) {
                  if (result.error.code === 'SESSION_NOT_FRESH') setReauth(true);
                  throw own(result.error.code === 'SESSION_NOT_FRESH' ? 'notice.confirmLogin' : 'notice.othersFailed');
                }
                setReauth(false); setMessage({ key: 'notice.othersSignedOut' });
              })}>{text('logins.signOutOthers')}</button></div>
          </div>}
          {settings === 'data' && <div className={styles.form}>
            <div><h3>{text('delete.cloudTitle')}</h3><p>{text('delete.cloud')}</p><button type="button" className="danger" disabled={working} onClick={() => setConfirm('cloud')}>{text('confirm.action.cloud')}</button></div>
            <div><h3>{text('delete.accountTitle')}</h3><p>{text('delete.account')}</p><button type="button" className="danger" disabled={working} onClick={() => setConfirm('account')}>{text('confirm.action.account')}</button></div>
            {onOpenData && <div><h3>{text('delete.browserTitle')}</h3><p>{text('delete.browser')}</p><button type="button" className="ghost btn-sm" onClick={() => { closeSettings(); onOpenData(); }}>{text('delete.browserData')}</button></div>}
          </div>}
        </div>}
      </>}
      {message && <p role={'key' in message && (message.key === 'notice.profileSaved' || message.key === 'notice.othersSignedOut') ? 'status' : 'alert'} className="notice">{notice(message)}</p>}
    </ImportDialog>}
  </Container>;
}
